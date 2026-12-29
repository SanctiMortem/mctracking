/**
 * Plain words for the notes players read: what an object description, an amount or a condition
 * says ("you control three or more Bears", "the number of creatures you control"), never JSON.
 */
import { chosenOne, namedThat, namesThat, speaksOfAnother, type ThatOne } from './thatOne';
import type { Ability, Amount, Condition, CopyExceptions, Cost, Effect, ObjectSpec, StaticEffect, TokenSpec, Who } from '../behaviour/types';
import { lastsWords, playWords } from './durations';

const UNCHANGED = /^(Equipment|Merfolk|Plains|Pegasus|Samurai|Treefolk|Vedalken|life|damage)$/;
/** "Elf" → "Elves", "ability" → "abilities", "creature card" → "creature cards". */
const plural = (w: string) => (UNCHANGED.test(w) || /s$/.test(w) ? w : /(El|Wol|Dwar)f$/.test(w) ? w.replace(/f$/, 'ves') : /[^aeiou]y$/.test(w) ? w.replace(/y$/, 'ies') : /(x|ch|sh)$/.test(w) ? `${w}es` : `${w}s`);
/** "artifact, creature or land". */
const orList = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} or ${xs[xs.length - 1]}` : xs[0] ?? '');
const PERMANENT_TYPES = ['artifact', 'battle', 'creature', 'enchantment', 'land', 'planeswalker'];
const STATE: Record<string, string> = { face_down: 'face-down', face_up: 'face-up' };

/** Does this description name more than one object ("up to two target creatures", "the chosen permanents")? */
export function isMany(s: ObjectSpec | undefined): boolean {
  if (!s) return false;
  if (s.quantifier === 'chosen_this_way' || s.quantifier === 'any_number' || s.quantifier === 'any_number_target') return true;
  return !['each', 'another_each', 'this', 'that', 'source_of_that', 'equipped', 'enchanted'].includes(s.quantifier) && (s.count === 'X' || s.countAmount !== undefined || (typeof s.count === 'number' && s.count > 1));
}

/** How many of them, and the words that start the description: "a ", "each other ", "up to 2 target ". */
function quantity(s: ObjectSpec, body: string): string {
  const n = s.countAmount !== undefined ? 'X' : s.count ?? 1;
  const several = n !== 1;
  switch (s.quantifier) {
    case 'each': return s.notThat || s.notThis ? 'each other ' : 'each ';
    case 'another_each': return 'each other ';
    case 'equipped': case 'enchanted': return `${s.quantifier} `;
    case 'another': return several ? `${n} other ` : 'another ';
    case 'target': if (s.notThis || s.notThat) return quantity({ ...s, quantifier: 'another_target', notThis: undefined, notThat: undefined }, body); return several ? `${s.min !== undefined && s.min < Number(n) ? `${s.min} ${Number(n) - s.min === 1 ? 'or' : 'to'} ` : ''}${n} target ` : 'target ';
    case 'up_to_target': if (s.notThis || s.notThat) return quantity({ ...s, quantifier: 'up_to_another_target', notThis: undefined, notThat: undefined }, body); return several ? `up to ${n} target ` : 'up to one target ';
    case 'another_target': return several ? `${n} other target ` : 'another target ';
    case 'up_to_another_target': return several ? `up to ${n} other target ` : 'up to one other target ';
    case 'any_number_target': return `any number of ${s.notThis || s.notThat ? 'other ' : ''}target `;
    case 'any_number': return `any number of ${s.notThis || s.notThat ? 'other ' : ''}`;
    case 'up_to': return `up to ${several ? n : 'one'} ${s.notThis || s.notThat ? 'other ' : ''}`;
    case 'one_or_more': return `one or more ${s.notThis || s.notThat ? 'other ' : ''}`;
    default: return s.notThis || s.notThat ? (several ? `${n} other ` : 'another ') : several ? `${n} ` : /^(another|up to|any number) /.test(body) ? '' : /^[aeiou]/i.test(body) ? 'an ' : 'a ';
  }
}

/** "a green creature you control", "each nonland permanent an opponent controls", "up to 2 target creatures", "it". */
/** "third" (from the top). */
const ordinalWord = (n: number) => ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh'][n - 1] ?? `${n}th`;

/** 115.4: "any target": a creature, planeswalker, battle or any player. */
export const isAnyTarget = (s: ObjectSpec): boolean => s.orPlayer === 'any' && ['creature', 'planeswalker', 'battle'].every((t) => s.anyTypes?.includes(t)) && s.anyTypes!.length === 3 && /target/.test(s.quantifier);
const OR_PLAYER: Record<string, string> = { any: 'player', opponent: 'opponent', you: 'you' };

export function specWords(given: ObjectSpec | undefined, many = false): string {
  if (!given) return 'it';
  // ("Up to X", once X is known: the number.)
  const s = typeof given.countAmount === 'number' ? { ...given, count: given.countAmount, countAmount: undefined } : given;
  if (isAnyTarget(s)) return `${quantity(s, 'target').trim()}${isMany(s) ? 's' : ''}`;
  // "Target planeswalker or target opponent", "a permanent you control or you": the players it speaks of are said too.
  if (s.orPlayer) {
    const p = OR_PLAYER[s.orPlayer] ?? String(s.orPlayer).replace(/_/g, ' ');
    const several = many || isMany(s);
    return `${specWords({ ...s, orPlayer: undefined }, many)} or ${p === 'you' ? p : /target/.test(s.quantifier) ? `target ${several ? `${p}s` : p}` : several ? `${p}s` : `${/^o/.test(p) ? 'an' : 'a'} ${p}`}`;
  }
  // "For each opponent, up to one target nonland permanent that player controls" (one choice with one limit): said as it is chosen.
  if (s.differentControllers && !s.zone && (s.quantifier === 'any_number_target' || s.quantifier === 'up_to_target')) return `${specWords({ ...s, differentControllers: undefined, controller: undefined, quantifier: 'up_to_target', count: 1 })} of each ${s.controller === 'opponent' ? 'opponent' : 'player'}`;
  // "Two target creatures controlled by the same opponent": whose they are is said once.
  if (s.sameController) return `${specWords({ ...s, sameController: undefined, controller: undefined }, many)} controlled by the same ${s.controller === 'opponent' ? 'opponent' : 'player'}`;
  if (s.quantifier === 'this') return 'this';
  if (s.quantifier === 'that' && s.exiledWith) return many ? 'the exiled cards' : 'the exiled card';
  if (s.quantifier === 'that' && s.paid === 'chosen') return `the ${s.types?.join(' ') || (s.noun ?? 'permanent')} chosen or revealed for the cost`;
  if (s.quantifier === 'that' && s.paid) return `the ${s.paid} ${s.types?.join(' ') || (s.noun ?? 'permanent')}`;
  if (s.quantifier === 'that') return many ? 'those cards' : s.noun === 'permanent' ? 'that permanent' : 'it';
  if (s.quantifier === 'source_of_that') return s.anyTypes?.length ? `that permanent (if it's ${specWords({ quantifier: 'a', anyTypes: s.anyTypes })})` : 'that permanent';
  if (s.quantifier === 'chosen_this_way') return 'the chosen permanents';
  if (s.quantifier === 'one_of_those') {
    const n = s.count ?? 1;
    // "A creature card from among them": which of them may be taken is part of it.
    const { quantifier: _q, count: _c, min: _m, zone: _z, noun: _n, ...kind } = s;
    void _q; void _c; void _m; void _z; void _n;
    const cards = s.noun === 'card' || s.noun === 'spell' || (!!s.zone && s.zone !== 'battlefield');
    if (Object.keys(kind).some((k) => k !== 'notThis')) {
      const w = specWords({ ...kind, quantifier: 'a', ...(cards ? { noun: 'card' as const } : {}) }, n !== 1);
      return `${s.min === 0 ? `up to ${n === 1 ? 'one' : n} ` : n === 1 ? '' : `${n} `}${s.min === 0 && n === 1 ? w.replace(/^an? /, '') : w} from among them`;
    }
    return n === 1 ? (s.min === 0 ? 'up to one of them' : 'one of them') : `${s.min === 0 ? 'up to ' : ''}${n} of them`;
  }
  const several = many || isMany(s) || s.quantifier === 'one_or_more';
  // "Target ability you control from an enchantment source": the types are its source's, never the ability's own.
  if (s.noun === 'ability' && (s.types?.length || s.anyTypes?.length)) {
    const from = specWords({ quantifier: 'a', noun: 'permanent', ...(s.types ? { types: s.types } : {}), ...(s.anyTypes ? { anyTypes: s.anyTypes } : {}) });
    return `${specWords({ ...s, types: undefined, anyTypes: undefined }, many)} from ${from} source`;
  }
  if (s.zones?.length) {
    const cards = specWords({ ...s, zones: undefined, controller: undefined, owner: undefined, zone: 'graveyard' }, many).replace(/ from (a graveyard|all graveyards|graveyards)/, '');
    return `${cards} from ${(s.controller ?? s.owner) === 'you' ? 'your' : 'a'} ${s.zones.join(' and/or ')}`;
  }
  if (s.position && s.zone === 'library') {
    const of = s.controller === 'that_player' || s.owner === 'that_player' ? "that player's" : s.controller === 'target_player' || s.owner === 'target_player' ? "target player's" : 'your';
    return `the ${s.position} ${s.countAmount !== undefined || s.count === 'X' ? 'X cards' : (s.count ?? 1) !== 1 ? `${s.count} cards` : 'card'} of ${of} library${s.countAmount !== undefined && s.countAmount !== 'X' ? `, where X is ${amountWords(s.countAmount)}` : ''}`;
  }
  // "Exile target player's graveyard": the player is the target.
  if (s.noun === 'graveyard' || s.noun === 'hand' || s.noun === 'library') {
    const h = s.controller && s.controller !== 'any' ? s.controller : s.owner;
    if (h === 'target_player') return `target player's ${s.noun}`;
  }
  const bits: string[] = [];
  if (s.is?.length) bits.push(...s.is.filter((x) => x !== 'commander' && !(x === 'token' && (!s.noun || s.noun === 'permanent' || s.noun === 'token') && !s.types?.length && !s.anyTypes?.length)).map((x) => STATE[x] ?? x));
  if (s.colors?.length) bits.push(s.colors.join(' or '));
  if (s.notColors?.length) bits.push(...s.notColors.map((c) => (c === 'colorless' ? 'colored' : `non${c}`)));
  if (s.abilityKind) bits.push(s.abilityKind);
  if (s.supertypes?.length) bits.push(...s.supertypes);
  if (s.notSupertypes?.length) bits.push(...s.notSupertypes.map((t) => `non${t}`));
  // (Neither an instant nor a sorcery: a permanent card, 110.4a.)
  const permanentCard = s.noun === 'card' && !!s.notTypes && ['instant', 'sorcery'].every((t) => s.notTypes!.includes(t));
  if (permanentCard) bits.push('permanent');
  if (s.notTypes?.length) bits.push(...s.notTypes.filter((t) => !permanentCard || (t !== 'instant' && t !== 'sorcery')).map((t) => `non${t}`));
  if (s.notSubtypes?.length) bits.push(...s.notSubtypes.map((t) => `non-${t}`));
  // All the permanent types together are "permanent" ("a permanent card").
  const anyPermanent = !!s.anyTypes && PERMANENT_TYPES.every((t) => s.anyTypes!.includes(t)) && !s.anyTypes.includes('instant');
  const plainNoun = s.is?.includes('token') && (!s.noun || s.noun === 'permanent') ? 'token' : s.noun === 'permanent' && s.subtypes?.length ? '' : s.noun;
  const typed = s.types?.length ? s.types.join(' ') : anyPermanent ? 'permanent' : s.anyTypes?.length ? (several && s.noun !== 'card' && s.noun !== 'spell' ? orList(s.anyTypes.map(plural)) : orList(s.anyTypes)) : '';
  // ("Creature cards from a graveyard": with a zone the plural is on "cards".)
  const zoned = (s.zone === 'hand' && (s.controller !== undefined || s.owner !== undefined)) || s.zone === 'graveyard' || s.zone === 'library' || s.zone === 'exile';
  const noun = s.is?.includes('ring_bearer') ? 'Ring-bearer' : s.is?.includes('commander') ? 'commander' : typed ? (s.noun === 'spell' || (s.noun === 'card' && !zoned) ? `${typed} ${s.noun}` : typed) : plainNoun?.replace(/_/g, ' ') ?? (s.subtypes?.length ? '' : 'permanent');
  // "Bears": a subtype on its own is the noun.
  if (s.subtypes?.length) bits.push(noun || !several ? orList(s.subtypes) : orList(s.subtypes.map(plural)));
  if (noun) bits.push(several && !zoned ? plural(noun) : noun);
  const holder = s.controller === 'any' || !s.controller ? s.owner : s.controller;
  const owns = s.zone && s.zone !== 'battlefield' && s.zone !== 'stack' ? '' : ({ you: 'you own', opponent: 'an opponent owns', that_player: 'that player owns', target_player: 'target player owns' } as Record<string, string>)[s.owner ?? ''] ?? '';
  const who = owns ? (s.controller === 'you' && s.owner === 'you' ? ' you both own and control' : ` ${s.controller === 'you' ? 'you control and ' : s.controller === 'opponent' || s.controller === 'any_opponent' ? 'an opponent controls and ' : ''}${owns}`) : s.notController === 'you' ? " you don't control" : s.controller === 'you' ? ' you control' : s.controller === 'opponent' || s.controller === 'any_opponent' ? ' an opponent controls' : s.controller === 'that_player' ? ' that player controls' : s.controller === 'target_player' ? ' target player controls' : s.controller === 'defending_player' ? ' the defending player controls' : '';
  const stats = [...(s.stat ? [s.stat] : []), ...(s.stats ?? [])];
  // ("With toughness less than or equal to that creature's": "its" would be the card's own.)
  const ownStat = (v: Amount) => amountWords(v).replace(/^its (power|toughness)$/, "that creature's $1");
  const limits = [
    ...stats.map((st) => `${st.stat === 'power_and_toughness' ? 'total power and toughness' : st.stat.replace('_', ' ')} ${compareWords(st.op, ownStat(st.value))}`),
    ...(s.totalManaValue ? [`total mana value ${compareWords(s.totalManaValue.op, amountWords(s.totalManaValue.value))}`] : []),
    ...(s.totalPower ? [`total power ${compareWords(s.totalPower.op, amountWords(s.totalPower.value))}`] : []),
    ...(s.hasKeyword ? [s.hasKeyword] : []),
    ...(s.hasKeywordAny?.length ? [orList(s.hasKeywordAny)] : []),
    ...(s.hasXInCost ? ['{X} in its mana cost'] : []),
    ...(s.manaCostIn?.length ? [`mana cost ${orList(s.manaCostIn)}`] : []),
    ...(s.manaValueParity ? [`${s.manaValueParity} mana value`] : []),
    ...(s.sameNameAs ? [`the same name as ${s.sameNameAs === 'this' ? 'this' : 'it'}`] : []),
    ...(s.toughnessOverPower ? ['toughness greater than its power'] : []),
    ...(s.differentNames ? ['different names'] : []),
    ...(s.differentManaValues ? ['different mana values'] : []),
    ...(s.noCounters ? [`no counters on ${several ? 'them' : 'it'}`] : []),
    ...(s.hasCounter ? [`${s.hasCounter === 'any' ? 'a counter' : `a ${s.hasCounter} counter`} on ${several ? 'them' : 'it'}`] : []),
  ];
  const zoneName = (z: string) => (z === 'hand' || z === 'graveyard' || z === 'library' ? `a ${z}` : z === 'command' ? 'the command zone' : z);
  // What else a description asks for, after the rest: none of it may be left out, or the player reads another set of objects.
  const more = [
    s.lacksCounter ? `without a ${s.lacksCounter} counter on ${several ? 'them' : 'it'}` : '',
    s.attackedThisTurn ? `that attacked this turn` : '',
    s.controlledThisTurn ? `that came under your control this turn` : '',
    s.attackingWhom ? `attacking ${s.attackingWhom === 'you' ? 'you' : s.attackingWhom === 'opponent' ? 'one of your opponents' : 'that player'}` : '',
    s.castFrom?.length ? `cast from ${orList(s.castFrom.map(zoneName))}` : '',
    s.notCastFrom?.length ? `cast from anywhere other than ${orList(s.notCastFrom.map(zoneName))}` : '',
    s.manaSpentFrom ? `cast with mana from ${specWords({ ...s.manaSpentFrom, quantifier: 'a' })}` : '',
    s.targets ? `that target${several ? '' : 's'} ${specWords(s.targets)}` : '',
    s.singleTarget ? 'with a single target' : '',
    s.createdWith ? 'created with this' : '',
    s.milledThisWay ? 'milled this way' : '',
    s.notChosenThisWay ? 'not chosen this way' : '',
    s.notPutThereThisWay ? `that ${several ? "weren't" : "wasn't"} put there this way` : '',
    s.notOfChosen ? `not of the chosen ${s.notOfChosen.replace('_', ' ')}` : '',
    s.notSharesCreatureTypeWith ? `that ${several ? "don't" : "doesn't"} share a creature type with a creature that convoked this` : '',
    s.shareCreatureType ? `that share a creature type with each other` : '',
    s.differentControllers ? 'controlled by different players' : '',
    s.notNamed?.length ? `not named ${orList(s.notNamed)}` : '',
    s.oneOfEach ? '(at most one of each type)' : '',
    s.nthThisTurn ? `(the ${ordinalWord(s.nthThisTurn)} one each turn)` : '',
  ].filter(Boolean).map((x) => ` ${x}`).join('');
  const stat = `${limits.length ? ` with ${limits.join(' and ')}` : ''}${s.lacksKeyword ? ` without ${s.lacksKeyword}` : ''}${s.ofChosen ? ` of the chosen ${s.ofChosen.replace('_', ' ')}` : ''}${s.notHost ? ' other than the one this is attached to' : ''}${s.attachedWith ? ` with ${specWords({ ...s.attachedWith, quantifier: 'a', count: undefined })} attached` : ''}${s.exiledWith ? ' exiled with this' : ''}${s.enteredThisTurn ? ' that entered this turn' : ''}${s.drawnThisTurn ? ' drawn this turn' : ''}${s.saddledThis ? ' that saddled it this turn' : ''}${s.sharesCreatureTypeWith ? ` that share${several ? '' : 's'} a creature type with ${s.sharesCreatureTypeWith === 'commander' ? 'your commander' : s.sharesCreatureTypeWith === 'this' ? 'this' : 'it'}` : ''}${more}`;
  const named = s.named?.length ? ` named ${orList(s.named)}` : '';
  // "A basic land card or a card named …": each alternative with its own description.
  const spread = !!s.anyOf?.length && s.anyOf.every((x) => x.controller || x.owner || (!s.zone && x.zone && x.zone !== 'battlefield'));
  if (s.anyOf?.length && s.is?.includes('commander')) return `${quantity(s, 'commander')}commander${holder === 'you' ? ' you own' : ''}, on the battlefield or in the command zone`;
  const alts = s.anyOf?.length ? orList(s.anyOf.map((x, k) => specWords({ noun: s.noun, ...x, quantifier: 'a', count: undefined, ...(s.zone ? { zone: undefined } : spread ? { controller: x.controller ?? s.controller, owner: x.owner ?? s.owner } : {}) }, several).replace(k && ['a', 'chosen', 'up_to'].includes(s.quantifier) ? /^$/ : /^an? /, ''))) : '';
  // ("Exile each artifact, each enchantment and each creature that …": the description belongs to the creatures alone.)
  if (s.quantifier === 'each' && !many && !s.notThis && !s.notThat && !s.zone && s.anyOf && s.anyOf.length > 1) {
    const each = s.anyOf.map((x) => specWords({ noun: s.noun, ...x, quantifier: 'each', count: undefined }));
    if (each.some((w) => / (that|with|without) /.test(w))) {
      const sorted = [...each.filter((w) => !/ (that|with|without) /.test(w)), ...each.filter((w) => / (that|with|without) /.test(w))];
      return `${sorted.slice(0, -1).join(', ')} and ${sorted[sorted.length - 1]}`;
    }
  }
  // (A record may say one thing twice, as a word of its own and in a list of kinds.)
  const body = alts || bits.filter((x, i) => bits.indexOf(x) === i).join(' ').trim();
  const q = many ? (s.notThis || s.notThat || s.quantifier === 'another' || s.quantifier === 'another_each' ? 'other ' : '') : quantity(s, body);
  const card = several ? 'cards' : 'card';
  const yours = holder === 'you';
  const theirs = holder === 'that_player' ? "that player's" : holder === 'target_player' ? "target player's" : holder === 'opponent' || holder === 'any_opponent' ? "an opponent's" : holder === 'defending_player' ? "the defending player's" : holder === 'its_controller' || typeof holder === 'object' ? "its controller's" : 'a';
  const graves = yours ? 'your graveyard' : theirs !== 'a' ? `${theirs} graveyard` : s.quantifier === 'each' || s.quantifier === 'another_each' ? 'all graveyards' : several ? 'graveyards' : 'a graveyard';
  const where = s.zone === 'hand' && zoned ? ` ${card}${named} from ${yours ? 'your' : theirs === 'a' ? "a player's" : theirs} hand` : s.zone === 'graveyard' ? ` ${card}${named} from ${graves}` : s.zone === 'exile' && s.owner && s.owner !== 'any' ? ` ${card}${named}${yours ? ' you own' : holder === 'that_player' ? ' that player owns' : holder === 'target_player' ? ' target player owns' : holder === 'opponent' ? ' an opponent owns' : ''} in exile` : s.zone === 'exile' ? ` ${card}${named}${s.exiledWith ? '' : ' in exile'}` : s.zone === 'library' ? ` ${card}${named}` : s.zone === 'command' ? `${yours ? ' you own' : ''}${named} in the command zone` : '';
  const each = s.countAmount !== undefined && s.countAmount !== 'X' && !many ? `, where X is ${amountWords(s.countAmount)}` : '';
  return `${q}${body}${where || named}${where || spread ? '' : who}${stat}${each}`.replace(/\s+/g, ' ').replace(/\bcard card\b/, 'card').replace(/\bcards? cards\b/, 'cards').replace(/\bspell cards?\b/, several ? 'spells' : 'spell').trim();
}

/** "less than 5", "3 or less", "4 or greater": a limit as the card words it. */
export function compareWords(op: string, v: string): string {
  // ("Or less" after a whole phrase is read as part of it: "less than or equal to the sacrificed creature's power".)
  const long = / /.test(v);
  switch (op) {
    case '<': return `less than ${v}`;
    case '<=': return long ? `less than or equal to ${v}` : `${v} or less`;
    case '>': return `greater than ${v}`;
    case '>=': return long ? `greater than or equal to ${v}` : `${v} or greater`;
    case '==': return long ? `equal to ${v}` : v;
    case '!=': return `other than ${v}`;
    default: return `${op} ${v}`;
  }
}

/** "can't block with more than one creature" (509.1b): what a rule with a limit forbids. */
export function capWords(action: string, limit: number): string {
  return `can't ${action.replace(/_/g, ' ')} with more than ${limit === 1 ? 'one creature' : `${limit} creatures`}`;
}

/** Numbers an ability works out as it goes, as a player says them. */
const REFS: Record<string, string> = {
  life_lost_this_way: 'the life lost this way', life_gained_this_way: 'the life gained this way', damage_dealt_this_way: 'the damage dealt this way',
  excess_damage_dealt_this_way: 'the excess damage dealt this way', damage_prevented: 'the damage prevented',
  cards_discarded_this_way: 'the number of cards discarded this way', greatest_discarded_this_way: 'the most cards one player discarded this way', cards_drawn_this_way: 'the number of cards drawn this way',
  sacrificed_this_way: 'the number of permanents sacrificed this way', destroyed_this_way: 'the number of permanents destroyed this way', exiled_this_way: 'the number of cards exiled this way',
  manifested_this_way: 'the number of cards manifested this way', permanents_countered_this_way: 'the number of permanents given counters this way',
  number_chosen: 'the number chosen', highest_number_chosen: 'the highest number chosen', die_result: 'the result of the roll', times_kicked: 'the number of times it was kicked',
  spells_cast_this_turn: 'the number of spells cast this turn', life_lost_this_turn: 'the life lost this turn', life_gained_this_turn: 'the life gained this turn',
  times_resolved_this_turn: 'the number of times this has resolved this turn', mana_produced: 'the mana produced', commander_casts: 'the number of times the commander was cast',
  opponents_attacked_this_combat: 'the number of opponents attacked this combat', opponents_attacked_this_turn: 'the number of opponents attacked this turn',
  greatest_life_total: 'the greatest life total', starting_life_total: 'the starting life total', unspent_mana: 'the unspent mana', colors_among: 'the number of colors among them',
  commander_identity_colors: "the number of colors in your commanders' color identity",
};

/** Cards counted where they are, not taken from there: "cards in your graveyard". */
const inZone = (w: string) => w.replace(/ from ((?:your|all|a|an|that|target|the)\b[^,]*?(?:graveyards?|hand)\b|graveyards)/, ' in $1');
/** A number about somebody or about some of the objects: "the life that player lost this turn", "the number of nontoken creatures destroyed this way". */
function refOf(ref: string, of: unknown): string | undefined {
  if (!of) return undefined;
  if (typeof of === 'string') {
    if (of === 'you') return undefined;
    if (of === 'opponent' || of === 'each_opponent') return ref === 'life_lost_this_turn' ? 'the life your opponents lost this turn' : ref === 'life_gained_this_turn' ? 'the life your opponents gained this turn' : undefined;
    const who = whoWords(of);
    return ref === 'life_lost_this_turn' ? `the life ${who} lost this turn` : ref === 'life_gained_this_turn' ? `the life ${who} gained this turn` : ref === 'spells_cast_this_turn' ? `the number of spells ${who} cast this turn` : undefined;
  }
  const done = ({ destroyed_this_way: 'destroyed', exiled_this_way: 'exiled', sacrificed_this_way: 'sacrificed', cards_discarded_this_way: 'discarded', cards_drawn_this_way: 'drawn' } as Record<string, string>)[ref];
  const s = of as ObjectSpec;
  return done && !['this', 'that'].includes(s.quantifier) && Object.keys(s).some((k) => k !== 'quantifier' && k !== 'noun') ? `the number of ${specWords(s, true)} ${done} this way` : undefined;
}

/** "3", "X", "the number of creatures you control", "its power", "that much". */
export function amountWords(a: Amount | undefined): string {
  if (a === undefined) return 'some';
  if (typeof a === 'number' || a === 'X') return String(a);
  if ('countOf' in a) {
    // ("Those cards" that were exiled: only the ones still there count.)
    if (a.countOf.quantifier === 'that' && a.countOf.zone === 'exile') return 'the number of those cards still in exile';
    // ("The number of artifacts your opponents control": all of theirs together.)
    const s = a.countOf.controller === 'opponent' ? { ...a.countOf, controller: undefined } : a.countOf;
    return `the number of ${a.countOf.quantifier === 'this' ? 'these' : inZone(specWords(s, true))}${s === a.countOf ? '' : ' your opponents control'}`;
  }
  if ('stat' in a && 'of' in a && a.of.quantifier === 'that' && a.of.paid) return a.of.paid === 'chosen' ? `the ${a.stat.replace('_', ' ')} of ${specWords(a.of)}` : `${specWords(a.of)}'s ${a.stat.replace('_', ' ')}`;
  const named = namedThat(a);
  if (named && 'stat' in a) return `${named.whose} ${a.stat.replace('_', ' ')}`;
  if ('stat' in a && 'of' in a) return `${a.of.quantifier === 'this' ? "this card's" : a.of.quantifier === 'that' && (a.of.noun === 'spell' || a.of.noun === 'card') ? `that ${a.of.noun}'s` : a.of.quantifier === 'that' && a.of.noun !== 'permanent' ? 'its' : `${specWords(a.of)}'s`} ${a.stat.replace('_', ' ')}`.replace(/^(.*, .*)'s (power|toughness|mana value)$/, 'the $2 of $1');
  if ('aggregate' in a) return `the ${a.aggregate} ${a.stat.replace('_', ' ')} among ${specWords(a.among, true)}`;
  if ('counters' in a) return typeof a.on === 'string' ? `the number of ${a.counters} counters ${a.on === 'you' ? 'you have' : `${whoWords(a.on)} has`}` : `the number of ${a.counters === 'any' ? '' : `${a.counters} `}counters ${named ? named.has : `on ${a.on.quantifier === 'that' ? 'it' : specWords(a.on)}`}`;
  // "the mana spent to cast it" names what it is about ("mana spent to cast is 0" said nothing of whom).
  if ('ref' in a && a.ref === 'mana_spent_to_cast') return `the mana spent to cast ${typeof a.of === 'object' && a.of.quantifier === 'that' ? 'it' : 'this'}`;
  if ('ref' in a) return a.ref === 'cards_in_hand' ? `the number of cards in ${!a.of || a.of === 'you' ? 'your' : `${typeof a.of === 'string' ? whoWords(a.of) : specWords(a.of)}'s`} hand` : a.ref === 'life_total' ? `${!a.of || a.of === 'you' ? 'your' : `${typeof a.of === 'string' ? whoWords(a.of) : specWords(a.of)}'s`} life total` : refOf(a.ref, a.of) ?? REFS[a.ref] ?? a.ref.replace(/_/g, ' ');
  // (Cards, not occasions: two discarded at once count as two.)
  if ('thisTurn' in a && !a.total && ['discards', 'draws'].includes(String((a.thisTurn as { on?: string }).on))) {
    const ev = a.thisTurn as { on: string; who?: string; what?: ObjectSpec };
    if (!ev.what) return `the number of cards ${ev.who === undefined || ev.who === 'you' ? 'you' : ev.who === 'opponent' ? 'your opponents' : whoWords(ev.who as never)} ${ev.on === 'draws' ? 'drew' : 'discarded'} this turn`;
  }
  if ('thisTurn' in a && a.total === 'mana_value') {
    const ev = a.thisTurn as { on?: string; who?: unknown; what?: ObjectSpec };
    if (ev.on === 'cast') return `the total mana value of the ${specWords(ev.what ?? { quantifier: 'a', noun: 'spell' }, true)} ${whoWords(ev.who)} cast this turn`;
  }
  if ('thisTurn' in a && a.total === 'damage') {
    const ev = a.thisTurn as { what?: ObjectSpec; source?: ObjectSpec; combat?: boolean; noncombat?: boolean; noncombatOnly?: boolean };
    const by = ev.source ?? ev.what;
    return `the ${ev.noncombat || ev.noncombatOnly || ev.combat === false ? 'noncombat ' : ev.combat ? 'combat ' : ''}damage dealt this turn${by ? ` by ${specWords({ ...by, quantifier: 'each', noun: by.noun === 'permanent' || !by.noun ? 'object' as never : by.noun }, true).replace(/\bobjects?\b/, 'sources')}` : ''}`;
  }
  if ('thisTurn' in a && a.different) return `the number of different ${specWords({ ...((a.thisTurn as { what?: ObjectSpec }).what ?? { quantifier: 'a', types: ['creature'] }), quantifier: 'each' }, true)} that ${pastEventWords({ ...(a.thisTurn as Record<string, unknown>), what: undefined }).replace(/^(a|an) \w+ /, '')} this turn`;
  if ('thisTurn' in a) return a.total === 'damage' ? 'the damage dealt this turn' : `the number of times ${pastEventWords(a.thisTurn as Record<string, unknown>)} this turn`;
  if ('asCast' in a) return `${amountWords(a.asCast)} as this was cast`;
  if ('multiply' in a) return a.by === 2 ? `twice ${amountWords(a.multiply)}` : a.by === 3 ? `three times ${amountWords(a.multiply)}` : a.by === 0.5 ? `half ${amountWords(a.multiply)}${a.round ? `, rounded ${a.round}` : ''}` : a.by === -1 ? `minus ${amountWords(a.multiply)}` : `${a.by} times ${amountWords(a.multiply)}`;
  // "The number of cards in your hand plus 1", "10 minus its mana value".
  if ('sum' in a) return a.sum.map((x, k) => { const w = amountWords(x); return !k ? w : typeof x === 'number' && x < 0 ? `minus ${-x}` : w.startsWith('minus ') ? w : `plus ${w}`; }).join(' ');
  if ('text' in a) return a.text;
  if ('countPlayers' in a) return a.where !== undefined ? `the number of ${a.countPlayers} for whom ${conditionWords(a.where)}` : `the number of ${a.countPlayers}${a.countPlayers === 'opponents' ? ' you have' : ''}`;
  // "the number of different card types among cards in your graveyard".
  if ('distinct' in a) {
    const z = a.among.zone && a.among.zone !== 'battlefield' ? a.among.zone : null;
    const permanent = (a.among.anyTypes ?? []).length >= 5 && !a.among.anyTypes!.includes('instant');
    const where = z ? `${permanent ? 'permanent ' : ''}cards in ${a.among.controller === 'you' || a.among.owner === 'you' ? 'your' : 'a'} ${z}` : specWords(a.among, true);
    return `the number of different ${a.distinct === 'card_type' ? `${permanent ? 'permanent ' : 'card '}types` : `${a.distinct}s`} among ${where}`;
  }
  if ('devotion' in a) return `your devotion to ${Array.isArray(a.devotion) ? a.devotion.join(' and ') : 'the chosen colour'}`;
  return 'a number';
}

const CONDITIONS: Record<string, string> = {
  did: 'that was done', did_not: "that wasn't done", kicked: 'it was kicked', foretold: 'it was foretold', cleave_paid: 'its cleave cost was paid', alt_cost_paid: 'its alternative cost was paid', new_since_last_upkeep: 'it came under your control since your last upkeep',
  cast_from_graveyard: 'it was cast from a graveyard', cast_from_hand: 'it was cast from a hand', cast_from_exile: 'it was cast from exile', was_cast: 'it was cast', cast_this_way: 'it was cast this way', escaped: 'it escaped',
  gift_promised: 'the gift was promised', city_blessing: "you have the city's blessing", full_party: 'you have a full party',
  renowned: 'it is renowned', monstrous: 'it is monstrous', saddled: 'it is saddled', suspected: 'it is suspected', solved: 'it is solved', harnessed: 'it is harnessed',
  any_combat: "it's a combat phase", your_combat: "it's combat on your turn", your_main_phase: "it's your main phase", first_combat_this_turn: "it's the first combat phase this turn", not_exerted_this_turn: "it hasn't been exerted this turn",
};

const OPS: Record<string, string> = { '<': 'is less than', '<=': 'is at most', '==': 'is', '>=': 'is at least', '>': 'is more than', '!=': "isn't" };

/** "you control three or more Bears", "no mana was spent to cast it", "a permanent you controlled left this turn". */
export function conditionWords(c: Condition): string {
  if (typeof c === 'string') return c;
  const k = c as { kind: string } & Record<string, unknown>;
  switch (k.kind) {
    case 'ring_tempted': return `the Ring has tempted you ${Number(k.atLeast)} or more times`;
    case 'controls': {
      const x = c as Extract<Condition, { kind: 'controls' }>;
      if (x.what.zone && x.what.zone !== 'battlefield' && x.atLeast === 1) return `there is ${inZone(specWords({ ...x.what, quantifier: 'a', controller: x.what.controller ?? (x.who === 'you' ? 'you' : undefined) }))}`;
      // "You control a legendary creature" (not "1 or more legendary creatures").
      if (x.atLeast === 1) return `${x.who === 'you' ? 'you control' : `${String(x.who).replace(/_/g, ' ')} controls`} ${specWords({ ...x.what, quantifier: x.what.quantifier === 'another' ? 'another' : 'a', controller: undefined })}`;
      const n =x.atLeast !== undefined ? `${x.atLeast} or more ` : x.fewerThan !== undefined ? `fewer than ${x.fewerThan} ` : x.exactly !== undefined ? `exactly ${x.exactly} ` : '';
      // ("If you both own and control this and a creature named …": meld.)
      const own = x.who === 'you' && x.what.owner === 'you';
      return `${own ? 'you both own and control' : x.who === 'you' ? 'you control' : `${String(x.who).replace(/_/g, ' ')} controls`} ${n}${specWords({ ...x.what, quantifier: ['enchanted', 'this', 'another'].includes(x.what.quantifier) ? x.what.quantifier : 'a', controller: undefined, ...(own ? { owner: undefined } : {}) }, !!n)}`;
    }
    case 'compare': {
      // "An opponent controls more lands than you": one single opponent's count against yours.
      const l = k.left as { countOf?: ObjectSpec }, r = k.right as { countOf?: ObjectSpec };
      if (k.op === '>' && l?.countOf?.controller === 'any_opponent' && r?.countOf?.controller === 'you') return `an opponent controls more ${specWords({ ...l.countOf, quantifier: 'each', controller: undefined }, true)} than you`;
      // "This is the second time it resolves this turn".
      const l2 = k.left as { ref?: string };
      if (l2?.ref === 'times_resolved_this_turn' && k.op === '==' && typeof k.right === 'number') return `this is the ${['', 'first', 'second', 'third', 'fourth', 'fifth'][k.right] ?? `${k.right}th`} time this resolves this turn`;
      return `${amountWords(k.left as Amount)} ${OPS[String(k.op)] ?? k.op} ${amountWords(k.right as Amount)}`;
    }
    case 'text': return String(k.text ?? 'what the card says');
    case 'not': {
      // ("Not (this or that)" is neither: the "not" belongs to each half, or the second reads as wanted.)
      const inner = k.of as { kind?: string; of?: Condition[] };
      if ((inner?.kind === 'or' || inner?.kind === 'and') && Array.isArray(inner.of)) return inner.of.map((x) => conditionWords({ kind: 'not', of: x } as Condition)).join(inner.kind === 'or' ? ' and ' : ' or ');
      const w = conditionWords(k.of as Condition);
      const flipped = w.replace(/^it is /, "it isn't ").replace(/^it was /, "it wasn't ").replace(/^you control /, "you don't control ").replace(/^you have /, "you don't have ").replace(/^you cast /, "you didn't cast ").replace(/^the gift was /, "the gift wasn't ").replace(/^there is an? /, 'there is no ');
      return flipped !== w ? flipped : `it isn't true that ${w}`;
    }
    case 'and': return (k.of as Condition[]).map(conditionWords).join(' and ');
    case 'or': return (k.of as Condition[]).map(conditionWords).join(' or ');
    // ("If it was attacking": nothing but the state asked.)
    case 'that_is': if ((k.what as ObjectSpec).paid) return `the ${(k.what as ObjectSpec).paid} ${(k.what as ObjectSpec).noun === 'card' ? 'card' : 'permanent'} was ${specWords({ ...(k.what as ObjectSpec), paid: undefined, quantifier: 'a' })}`; if ((k.what as ObjectSpec).noCounters && Object.keys(k.what as object).every((x) => ['quantifier', 'noCounters', 'noun'].includes(x))) return 'it had no counters on it'; if (k.justMoved) return `${specWords({ ...(k.what as ObjectSpec), quantifier: (k.what as ObjectSpec).quantifier === 'another' ? 'another' : 'a' })} was put there this way`; if (Object.keys(k.what as object).every((x) => x === 'quantifier' || x === 'is')) return `it is ${((k.what as ObjectSpec).is ?? []).join(' and ')}`; return `it is ${specWords({ ...(k.what as ObjectSpec), quantifier: (k.what as ObjectSpec).quantifier === 'another' ? 'another' : 'a' })}`;
    case 'turn': return k.whose === 'that_player' ? "it's that player's turn" : k.whose === 'your' ? "it's your turn" : k.whose === 'opponent' ? "it's an opponent's turn" : "it isn't your turn";
    case 'mana_spent_from': return `mana from ${specWords({ ...(k.what as ObjectSpec), quantifier: 'a' })} was spent to cast it`;
    case 'discarded_this_way': return `${k.who === 'you' ? 'you' : whoWords(k.who as Who)} discarded ${specWords({ ...(k.what as ObjectSpec), quantifier: 'a' })} this way`;
    case 'this_turn': return `${pastEventWords(k.event as Record<string, unknown> | undefined)} this turn`;
    case 'last_turn': return `${pastEventWords(k.event as Record<string, unknown> | undefined)} last turn`;
    default: return CONDITIONS[k.kind] ?? k.kind.replace(/_/g, ' ');
  }
}

/**
 * An event that happened, as a player says it ("you attacked with two or more creatures", "a creature died",
 * "you gained life"), for "only if … this turn" (602.5b) and "if … this turn" conditions.
 */
export function pastEventWords(ev: Record<string, unknown> | undefined): string {
  if (!ev) return 'it happened';
  const on = String(ev.on ?? '');
  const who = ev.who === undefined || ev.who === 'you' ? 'you' : ev.who === 'opponent' || ev.who === 'an_opponent' ? 'an opponent' : String(ev.who).replace(/_/g, ' ');
  const what = (fallback: string) => (ev.what && typeof ev.what === 'object' ? specWords({ ...(ev.what as ObjectSpec), quantifier: /^another/.test((ev.what as ObjectSpec).quantifier) ? 'another' : 'a' }) : fallback);
  const NUM = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  switch (on) {
    case 'attack_declared': {
      const min = typeof ev.min === 'number' ? ev.min : 1;
      if (typeof ev.totalPower === 'number') return `${who} attacked with creatures with total power ${ev.totalPower} or greater`;
      return min > 1 ? `${who} attacked with ${NUM[min] ?? min} or more creatures` : `${who} attacked`;
    }
    case 'attacks': return `${what('a creature')} attacked`;
    case 'cast': return ev.alt === 'warp' ? 'a spell was warped' : `${ev.who === 'any' ? 'a player' : who} cast ${what('a spell')}`;
    case 'any_of': return (Array.isArray(ev.events) ? ev.events : []).map((x) => pastEventWords(x as Record<string, unknown>)).join(' or ');
    case 'enters': return `${what('a permanent')} entered the battlefield`;
    case 'dies': return `${what('a creature')} died`;
    case 'leaves': return `${what('a permanent')} left the battlefield`;
    case 'put_into_graveyard': {
      const s = ev.what as ObjectSpec | undefined, of = s?.owner ?? (s?.noun === 'card' ? s.controller : undefined);
      const it = s ? specWords({ ...s, quantifier: 'a', owner: undefined, ...(of && of === s.controller ? { controller: undefined } : {}) }) : 'a card';
      return `${it} was put into ${of === 'you' ? 'your' : of === 'opponent' ? "an opponent's" : of === 'that_player' ? "that player's" : 'a'} graveyard${ev.from ? ` from ${ev.from === 'battlefield' ? 'the battlefield' : String(ev.from).replace(/_/g, ' ')}` : ''}`;
    }
    case 'destroyed': return `${what('a permanent')} was destroyed by a spell or ability${ev.by === 'opponent' ? ' an opponent controls' : ev.by === 'you' ? ' you control' : ''}`;
    case 'sacrifices': return `${who} sacrificed ${what('a permanent')}`;
    case 'gains_life': return `${who} gained life`;
    case 'loses_life': return `${who} lost life`;
    case 'token_created': return `${who} created a token`;
    case 'draws': return `${who} drew a card`;
    case 'keyword_action': {
      const n = String(ev.name ?? '').replace(/_/g, ' ');
      return `${who} ${!n ? 'did that' : n === 'face a dilemma' ? 'faced a dilemma' : /bend$/.test(n) ? n.replace(/bend$/, 'bent') : /e$/.test(n) ? `${n}d` : `${n}ed`}`;
    }
    case 'step': return `${String(ev.whose ?? '') === 'your' ? 'your' : 'the'} ${ev.step === 'end_combat' ? 'end of combat' : String(ev.step ?? 'step').replace(/_/g, ' ')} step began`;
    default: return `${on.replace(/_/g, ' ') || 'it'} happened`;
  }
}

const an = (w: string) => (/^([aeiou]|X\/|8\/)/i.test(w) ? `an ${w}` : `a ${w}`);
/** "draw" → "draws", "search" → "searches", "scry" → "scries". */
export const third = (v: string) => (/[^aeiou]y$/.test(v) ? v.replace(/y$/, 'ies') : /(s|x|ch|sh)$/.test(v) ? `${v}es` : `${v}s`);

/** A player as a sentence names them ("each opponent", "that player", "its controller"). */
export function whoWords(w: unknown): string {
  switch (w) {
    case undefined: case 'you': return 'you';
    case 'it': return 'this';
    case 'controller_of_target': return "the target's controller";
    case 'owner_of_target': return "the target's owner";
    case 'owner_of_exiled': return "the exiled card's owner";
    case 'chosen_player': return 'the chosen player';
    case 'chosen_players': return 'each chosen player';
    case 'other_chosen_player': return 'the other chosen player';
    case 'defending_player': return 'the defending player';
    case 'attacking_player': return 'the attacking player';
    case 'chose_highest_number': return 'each player who chose the highest number';
    case 'not_lowest_number': return "each player who didn't choose the lowest number";
    case 'any_opponent': return 'an opponent';
    case 'target_player_or_planeswalker': return 'target player or planeswalker';
    default: return String(w).replace(/_/g, ' ');
  }
}
/** "your" / "that player's". */
const whose = (w: unknown) => (w === undefined || w === 'you' ? 'your' : /s$/.test(whoWords(w)) ? `${whoWords(w)}'` : `${whoWords(w)}'s`);

/** Is this amount said in a word or two on its own ("3", "X"), or does it need "…, where X is …"? */
const plainAmount = (n: Amount | undefined) => n === undefined || typeof n === 'number' || n === 'X';
const isThatMuch = (n: Amount | undefined) => typeof n === 'object' && 'ref' in n && n.ref === 'that_much';
/** The letter for a number worked out later: X, or Y when the number is itself about the X that was paid. */
const letterFor = (n: Amount | undefined) => (JSON.stringify(n ?? '').includes('"X"') ? 'Y' : 'X');
const whereIs = (letter: string, n: Amount | undefined) => `, where ${letter} is ${isThatMuch(n) ? 'that number' : amountWords(n)}`;

/** A count and its noun, and the words that explain the count when it isn't a plain number: ["X cards", ", where X is …"]. */
function countOfThings(n: Amount | undefined, one: string, uncounted = false): [string, string] {
  const things = uncounted ? one : plural(one);
  if (n === undefined) return [uncounted ? `some ${one}` : `some ${things}`, ''];
  if (plainAmount(n)) return [`${String(n)} ${n === 1 ? one : things}`, ''];
  if (isThatMuch(n)) return [`that ${uncounted ? 'much' : 'many'} ${things}`, ''];
  const l = letterFor(n);
  return [`${l} ${things}`, whereIs(l, n)];
}

/** "+2/+0", "+X/+0, where X is twice the number of cards discarded this way", "−X/−X, where …". */
function sizeChange(p: Amount, t: Amount): string {
  const wheres: string[] = [];
  const used = new Map<string, string>();
  const one = (a: Amount): string => {
    const minus = typeof a === 'object' && 'multiply' in a && a.by < 0;
    const base: Amount = minus ? ((a as { multiply: Amount; by: number }).by === -1 ? (a as { multiply: Amount }).multiply : { ...(a as { multiply: Amount; by: number }), by: -(a as { by: number }).by }) : a;
    if (typeof base === 'number') return `${(minus ? -base : base) < 0 ? '−' : '+'}${Math.abs(base)}`;
    const sign = minus ? '−' : '+';
    if (base === 'X') return `${sign}X`;
    const key = JSON.stringify(base);
    let l = used.get(key);
    if (!l) { l = used.size || letterFor(base) === 'Y' ? 'Y' : 'X'; used.set(key, l); wheres.push(whereIs(l, base)); }
    return `${sign}${l}`;
  };
  return `${one(p)}/${one(t)}${wheres.join(' and').replace(/ and, where/, ' and')}`;
}

/** How a copy differs from what it copies (707.9): "it isn't legendary, it's a 1/1 and has haste". */
export function exceptionWords(x: CopyExceptions | undefined): string {
  if (!x) return '';
  const colors = x.colors ? (x.colors.length ? x.colors.join(' and ') : 'colorless') : '';
  const size = x.power !== undefined && x.toughness !== undefined ? (plainAmount(x.power) && plainAmount(x.toughness) ? `${String(x.power)}/${String(x.toughness)}` : 'X/X') : '';
  const kinds = [...(x.setCreatureTypes ?? []), ...(x.addSubtypes ?? []), ...(x.addTypes ?? [])];
  const is = [size, colors, ...kinds].filter(Boolean).join(' ');
  const has = [...(x.keywords ?? []), ...(x.abilities ?? []).map(gainedWords)];
  return [
    x.notLegendary ? "isn't legendary" : '',
    is ? `is ${size || kinds.length ? an(is) : is}${kinds.length && !x.setCreatureTypes ? ' in addition to its other types' : ''}${size === 'X/X' ? `, where X is ${amountWords(x.power)},` : ''}` : '',
    has.length ? `has ${has.join(', ')}` : '',
    x.counters ? `enters with ${countersOn(x.counters)}` : '',
    x.noManaCost ? 'has no mana cost' : x.manaCost ? `costs ${x.manaCost}` : '',
  ].filter(Boolean).join(' and ');
}
/** "a +1/+1 counter on it", "X +1/+1 counters on it, where X is …". */
function countersOn(c: { counter: string; amount: Amount; if?: ObjectSpec } | { counter: string; amount: Amount; if?: ObjectSpec }[]): string {
  return (Array.isArray(c) ? c : [c]).map((x) => {
    const [k, w] = countOfThings(x.amount, `${x.counter} counter`);
    return `${x.amount === 1 ? an(`${x.counter} counter`) : k} on it${w}${x.if ? ` if it's ${specWords({ ...x.if, quantifier: 'a' })}` : ''}`;
  }).join(' and ');
}

/** "a 1/1 white Soldier creature token with flying", "a Treasure token", "a token that's a copy of it". */
function tokenWords(t: TokenSpec | undefined, n: Amount | undefined): string {
  if (!t) return 'a token';
  const state = `${t.tapped ? ' tapped' : ''}${t.tapped && t.attacking ? ' and' : ''}${t.attacking ? ' attacking' : ''}`;
  const single = n === 1 || n === undefined;
  // (Before the noun: "… with haste tapped" would read as part of the ability.)
  const first = !t.copyOf && !!t.tapped && !t.attacking;
  if (t.copyOf) {
    const [things, where] = countOfThings(n, 'token');
    return `${single ? "a token that's a copy" : `${things} that are copies`} of ${specWords(t.copyOf)}${state}${t.exceptions ? `, except ${single ? `it ${exceptionWords(t.exceptions)}` : `they ${exceptionWords(t.exceptions).replace(/^isn't/, "aren't").replace(/^has /, 'have ').replace(/^is /, 'are ')}`}` : t.except ? `, except ${t.except}` : ''}${where}`;
  }
  const size = t.power !== undefined && t.toughness !== undefined ? `${t.power}/${t.toughness} ` : '';
  // Card types are lower case ("artifact", "creature"), creature types and the like capitalised; a name made of
  // the creature types is said once ("a 1/1 green Elf Warrior creature token").
  const types = (t.types ?? []).filter((x) => x !== 'token');
  const subs = types.filter((x) => /^[A-Z]/.test(x));
  const kinds = types.filter((x) => !/^[A-Z]/.test(x) && x !== 'legendary').join(' ');
  const nameWords = new Set((t.name ?? '').split(' '));
  const said = !size || !subs.length || subs.join(' ').split(' ').every((x) => nameWords.has(x)) && (t.name ?? '').split(' ').length <= subs.join(' ').split(' ').length;
  const body = `${first ? 'tapped ' : ''}${types.includes('legendary') ? 'legendary ' : ''}${size}${(t.colors ?? []).join(' and ')} ${said ? t.name ?? '' : subs.join(' ')} ${size || types.includes('land') || t.abilities?.length ? kinds : ''} token`.replace(/\s+/g, ' ').trim();
  const named = said ? '' : ` named ${t.name}`;
  const [things, where] = countOfThings(n, body);
  // (A land's types say what mana it makes: "a land token that is a Plains, Island and Swamp".)
  const landTypes = types.includes('land') && !size && said && subs.length && !subs.includes(t.name ?? '') ? ` that is ${an(subs.length > 1 ? `${subs.slice(0, -1).join(', ')} and ${subs[subs.length - 1]}` : subs[0])}` : '';
  // (A token that arrives with counters for creatures counts the others: it isn't there yet.)
  const others = (a: Amount): Amount => (typeof a === 'object' && 'countOf' in a && a.countOf.quantifier === 'each' && !a.countOf.zone && a.countOf.types?.some((x) => types.includes(x)) ? { ...a, countOf: { ...a.countOf, notThis: true } } : a);
  const counters = (t.counters ?? []).map((c) => { const [k, w] = countOfThings(others(c.amount), `${c.counter} counter`); return `${c.amount === 1 ? an(`${c.counter} counter`) : k} on it${w}`; });
  const withs = [...(t.keywords ?? []), ...counters, ...(t.abilities ?? []).map(gainedWords)];
  const sized = t.sizeAmount !== undefined && !plainAmount(t.sizeAmount) ? `${where ? ' and' : ', where'} X is ${amountWords(t.sizeAmount)}` : '';
  return `${single ? an(body) : things}${named}${landTypes}${withs.length ? ` with ${withs.join(', ')}` : ''}${first ? '' : withs.length && state ? `, ${state.trim()}` : state}${where}${sized}`;
}

/** When a delayed trigger happens: "at the beginning of the next end step", "at end of combat", "when it dies". */
function whenWords(ev: Record<string, unknown>, repeats: boolean): string {
  const when = repeats ? 'whenever' : 'when';
  const what = (ev.what && typeof ev.what === 'object' ? (ev.what as ObjectSpec).quantifier === 'that' && repeats && ev.on === 'dies' ? 'one of them' : specWords(ev.what as ObjectSpec) : 'it');
  switch (ev.on) {
    case 'step': {
      if (ev.step === 'end_combat') return 'at end of combat';
      const step = ({ end: 'end step', combat: 'combat', main1: 'main phase', main2: 'main phase' } as Record<string, string>)[String(ev.step)] ?? String(ev.step).replace(/_/g, ' ');
      const which = ev.step === 'combat' ? (repeats ? 'each combat' : 'the next combat') : ev.whose === 'your_next' ? `your next ${step}` : ev.whose === 'your' ? `your ${step}` : ev.whose === 'that_turn' ? `that turn's ${step}` : repeats ? `each ${step}` : `the next ${step}`;
      return `at the beginning of ${which}`;
    }
    case 'attacks': return `${when} ${what} attacks`;
    case 'landfall': return `${when} a land you control enters`;
    case 'becomes_tapped': return `${when} ${ev.what ? what : 'this'} becomes tapped`;
    case 'becomes_blocked': return `${when} ${ev.what ? what : 'this'} becomes blocked`;
    case 'dies': return `${when} ${what} dies`;
    // (Only by the ways it names: "when it dies or is put into exile", earthbend, 701.66a. Back in a hand it does nothing.)
    case 'leaves': {
      const to = Array.isArray(ev.to) ? (ev.to as string[]) : ev.to ? [String(ev.to)] : [];
      const ways = to.map((z) => (({ graveyard: 'dies', exile: 'is put into exile', hand: "is returned to its owner's hand", library: "is put into its owner's library" }) as Record<string, string>)[z] ?? `is put into the ${z} zone`);
      return `${when} ${what} ${ways.length ? ways.join(' or ') : 'leaves the battlefield'}${ev.withoutDying ? ' without dying' : ''}`;
    }
    case 'enters': return `${when} ${what} enters`;
    case 'mana_spent': return `${when} that mana is spent on ${what}`;
    case 'tapped_for_mana': return `${when} ${what} is tapped for mana`;
    case 'deals_combat_damage_to_player': return `${when} ${what} deals combat damage to ${ev.player && ev.player !== 'any' ? whoWords(ev.player) : ev.to && typeof ev.to === 'string' && ev.to !== 'player' && ev.to !== 'any' ? whoWords(ev.to) : 'a player'}`;
    case 'any_of': return whenWords(((ev.events as Record<string, unknown>[]) ?? [{}])[0] ?? {}, repeats);
    default: return `${when} ${pastEventWords(ev)}`;
  }
}

/** What something becomes: "a copy of it", "a Forest land", "a 3/3 black Beholder creature with menace", "a Bear in addition to its other types". */
function becomesWords(x: Extract<Effect, { kind: 'becomes' }>): string {
  if (x.copyOf) return `a copy of ${specWords(x.copyOf)}${x.exceptions ? `, except it ${exceptionWords(x.exceptions)}` : ''}`;
  const types = x.setTypes ?? x.addTypes ?? [];
  const kinds = types.filter((t) => !/^[A-Z]/.test(t));
  const subs = [...(Array.isArray(x.setSubtypes) ? x.setSubtypes : x.setSubtypes ? ['chosen type'] : []), ...types.filter((t) => /^[A-Z]/.test(t)), ...(x.addSubtypes ?? [])];
  const colors = [...(x.colors ?? []), ...(x.addColors ?? [])];
  const size = x.power !== undefined && x.toughness !== undefined ? (plainAmount(x.power) && plainAmount(x.toughness) ? `${String(x.power)}/${String(x.toughness)}` : 'X/X') : '';
  const noun = [...(x.setSupertypes ?? []), size, colors.join(' and '), ...subs, ...kinds].filter(Boolean).join(' ');
  // (Also with a size: "a 3/3 Elemental creature in addition to its other types", still the land it was.)
  const adds = !x.setTypes && !x.setSubtypes && (kinds.length > 0 || subs.length > 0);
  const keepsColors = !x.colors && !!x.addColors?.length;
  const body = !noun ? '' : !kinds.length && !subs.length && !size ? noun : an(noun);
  const extra = [
    x.name ? `named ${x.name}` : '',
    x.keywords?.length ? `with ${x.keywords.join(', ')}` : '',
    adds ? `in addition to its other ${keepsColors ? 'colors and ' : ''}types` : keepsColors ? 'in addition to its other colors' : '',
  ].filter(Boolean).join(' ');
  return `${body}${body && extra ? ' ' : ''}${extra}${size === 'X/X' && x.power !== 'X' ? `${lastsWords(x.duration)}, where X is ${amountWords(x.power)}` : ''}`;
}

/** A card from whoever's graveyard it is: it goes to its owner's hand (400.3), not to yours. */
export const anyGraveyard = (s: ObjectSpec): boolean => s.quantifier !== 'this' && s.quantifier !== 'that' && s.controller === undefined && s.owner === undefined && s.zone === 'graveyard';

/** An ability something gains, told as the card would: `"{3}: attach this to …"`, `"equipped creature gets +3/+3"`. */
function gainedWords(a: Ability): string {
  if (a.kind === 'keyword') return a.name;
  if (a.kind === 'static') return `“${ruleWords(a.effect)}”`;
  if (a.kind !== 'activated') return a.kind === 'triggered' ? `“${whenWords(a.event as Record<string, unknown>, true)}${a.condition ? `, if ${conditionWords(a.condition)}` : ''}, ${a.optional ? 'you may ' : ''}${effectsWords(a.effects)}”` : 'an ability';
  // (Said by its name, equip tells its timing too, 702.6a.)
  if (a.keyword === 'equip' && a.costs.every((c) => c.kind === 'mana')) return `equip ${a.costs.map((c) => costsSaid([c])).join('')}`;
  const costs = a.costs.map((c) => (c.kind === 'tap' ? '{T}' : c.kind === 'pay_life' ? costsSaid([c], true) : costsSaid([c])));
  return `“${costs.join(', ')}: ${effectsWords(a.effects)}”`;
}

/** A rule about one named permanent, for a note: "Gingerbrute can't be blocked except by creatures with haste". */
export const ruleAbout = (name: string, r: StaticEffect, once = false): string => ruleWords({ ...r, what: { quantifier: 'that' } } as StaticEffect, once).replace(/^it\b/, () => name).replace(/^(.*?)\bit\b/, (all, a: string) => (all.startsWith(name) ? all : `${a}${name}`));
/** Everything a permanent gains and loses at once: keywords, quoted abilities, "all other abilities". */
export const grantAbout = (name: string, g: { keywords?: string[]; abilities?: Ability[]; remove?: string[]; removeAll?: boolean }): string => {
  const gains = [...(g.keywords ?? []), ...(g.abilities ?? []).map(gainedWords)].join(', ');
  const loses = g.removeAll ? (gains ? 'all other abilities' : 'all abilities') : g.remove?.join(', ') ?? '';
  return `${name} ${[gains && `gains ${gains}`, loses && `loses ${loses}`].filter(Boolean).join(' and ')}`;
};

/** What a rule an effect sets up says ("it attacks each combat if able", "its controller can't cast spells"). */
function ruleWords(r: StaticEffect, /** It holds for this combat alone. */ once = false): string {
  const about = 'what' in r && r.what ? specWords(r.what as ObjectSpec) : '';
  const manyOf = 'what' in r ? isMany(r.what as ObjectSpec) : false;
  const does = (v: string) => (manyOf ? v : third(v));
  switch (r.kind) {
    case 'cant': {
      if (r.action === 'cast_spells' && r.who) return `${whoWords(r.who)} can't cast ${r.what ? specWords(r.what, true) : 'spells'}`;
      const subject = about || whoWords(r.who);
      if (r.action === 'life_change') return `${about ? `${about}'s` : whose(r.who)} life total can't change`;
      if (r.action === 'have_damage_prevented' || r.action === 'have_combat_damage_prevented') return `${r.action === 'have_damage_prevented' ? '' : 'combat '}damage${about ? ` from ${about}` : ''} can't be prevented`;
      if (r.action === 'be_blocked') {
        if (r.detail === 'more_than_one') return `${subject} can't be blocked by more than one creature`;
        if (!r.by) return `${subject} can't be blocked`;
        if (r.by.lacksKeyword) return `${subject} can't be blocked except by creatures with ${r.by.lacksKeyword}`;
        return `${subject} can't be blocked by ${specWords(r.by, true)}`;
      }
      const acts: Record<string, string> = {
        attack_you: "can't attack you", attack_owner: "can't attack its owner", lose: "can't lose the game", win: "can't win the game",
        draw_extra: "can't draw extra cards", be_countered: "can't be countered",
        be_attacked: "can't be attacked",
        assign_combat_damage: manyOf ? 'deal no combat damage' : 'deals no combat damage',
        have_counters_put: `can't have ${r.counter ? `${r.counter} ` : ''}counters put on ${manyOf ? 'them' : 'it'}`, get_counters: `can't get ${r.counter ? `${r.counter} ` : ''}counters`, have_keyword: `can't have ${r.detail ?? 'that ability'}`, attack_same_player_again: "can't attack the same player again",
      };
      // "Can't attack / block with more than one creature": a limit, not a ban.
      if (r.limit !== undefined && (r.action === 'block' || r.action === 'attack' || r.action === 'attack_you')) return r.what ? `no more than ${r.limit} of ${subject} can ${r.action === 'attack_you' ? 'attack you' : r.action} each combat` : `${subject} ${capWords(r.action, r.limit)}`;
      return `${subject} ${acts[r.action] ?? `can't ${r.action.replace(/_/g, ' ')}`}${r.action === 'block' && r.whom ? ` ${specWords(r.whom)}` : ''}`;
    }
    case 'must': return r.action === 'be_blocked' ? `${about} must be blocked if able` : `${about} ${does(r.action)}${r.whom === 'you' ? ' you' : r.whom ? ' an opponent' : ''} ${once ? 'this' : 'each'} combat if able`;
    // ("Each player gains control of all creatures they own", Homeward Path.)
    case 'control': return r.who === 'its_owner' ? `each player gains control of ${about} they own` : `${whoWords(r.who)} ${r.who === undefined || r.who === 'you' ? 'gain' : 'gains'} control of ${about}`;
    case 'add_types': return r.subtypes === 'every_creature_type' ? `${about} ${does('gain')} all creature types` : `${about} ${does('become')} ${[...(r.supertypes ?? []), ...(Array.isArray(r.subtypes) ? r.subtypes : r.subtypes ? [r.subtypes.replace(/_/g, ' ')] : []), ...(r.types ?? [])].join(' ')}${r.supertypes && !r.types && !r.subtypes ? '' : ' in addition to other types'}`;
    case 'set_pt': return `${about} ${manyOf ? 'have' : 'has'} base power and toughness ${plainAmount(r.power) && plainAmount(r.toughness) ? `${String(r.power)}/${String(r.toughness)}` : `X/X, where X is ${amountWords(r.power)}`}`;
    case 'pump_all': return `${about} ${does('get')} ${sizeChange(r.power, r.toughness)}`;
    case 'grant_all': return `${inZone(about)} ${does('gain')} ${r.keywords.join(', ') || 'an ability'}`;
    case 'goaded': return `${about} ${manyOf ? 'are' : 'is'} goaded`;
    case 'damage_by_toughness': return `${about} ${does('assign')} combat damage equal to toughness instead of power`;
    case 'damage_life_floor': return `damage can't reduce ${whose(r.who)} life total to less than ${r.floor}`;
    case 'attack_despite_defender': return `${about} can attack as though without defender`;
    case 'assign_as_unblocked': return `${about} can assign combat damage as though unblocked`;
    case 'crew_power': return `${about} ${[r.only !== 'saddle' && does('crew'), r.only !== 'crew' && does('saddle')].filter(Boolean).join(' and ')} as though its power were ${r.useToughness ? 'its toughness' : `${r.plus ?? 0} greater`}`;
    case 'extra_block': return `${about} can block ${r.amount === 'any' ? 'any number of' : `${r.amount} more`} creature${r.amount === 1 ? '' : 's'}`;
    case 'choose_combat': return `${whoWords(r.who)} ${r.who === 'you' ? 'choose' : 'chooses'} which creatures ${[r.attackers && 'attack', r.blockers && 'block'].filter(Boolean).join(' and ')}`;
    case 'cost_change': return `${specWords(r.what, true)}${r.who === 'opponent' ? ' opponents cast' : r.who === 'any' ? '' : ' you cast'} cost ${r.delta.replace(/^[+-]/, '')} ${/^-/.test(r.delta) ? 'less' : 'more'}`;
    case 'keep_mana': return `${whoWords(r.who)} ${r.who === 'you' ? "don't" : "doesn't"} lose unspent ${r.only?.length ? `${r.only.join(' or ')} ` : ''}mana as steps and phases end`;
    case 'free_cast': return `${whoWords(r.who)} may cast ${specWords(r.what)} without paying its mana cost`;
    case 'play_from': return `${whoWords(r.who)} may ${r.mode} ${specWords({ ...r.what, quantifier: 'each', zone: undefined }, true)} from ${whose(r.who)} ${r.zone === 'library_top' ? 'library (top card)' : r.zone}`;
    case 'cast_as_though_flash': return `${whoWords(r.who)} may cast ${specWords(r.what, true)} as though they had flash`;
    case 'no_max_hand_size': return `${whoWords(r.who)} ${r.who === 'you' ? 'have' : 'has'} no maximum hand size`;
    case 'extra_land': return `${whoWords(r.who)} may play ${r.amount} more land${r.amount === 1 ? '' : 's'}`;
    case 'activate_more': return `${specWords(r.what, true)} can ${r.keyword} ${r.times === 2 ? 'twice' : `${r.times} times`} each turn`;
    case 'unparsed': return r.text;
    default: return `${about ? `${about}: ` : ''}${r.kind.replace(/_/g, ' ')}`;
  }
}


/**
 * How the words are read. `actor`: whom they are addressed to ("may" asked of another player: "draw 1 card", not
 * "that player draws"), with `you` the name of the ability's controller then. `known`: an effect with every number
 * the engine knows now; `it`: puts a name in place of "it". Both only while they still hold: once an earlier part has
 * changed the table the numbers stay in words ("create X tokens, where X is the number of counters on this"), and
 * once an earlier part chose or made a new object, "it" is that object, which nobody knows yet.
 */
export interface WordsEnv { actor?: Who; you?: string; known?: (e: Effect) => Effect; it?: (words: string) => string; /** The kind of the effect these follow ("was returned this way"). */ last?: string; /** What "it" is when they begin is several objects. */ several?: boolean; /** What "that" object of an amount is, for naming it where "it" would be another (rules/stack/thatOne.ts). */ that?: ThatOne }
interface WordsState extends WordsEnv { fresh: boolean; stale: boolean; /** This card was spoken of before: "it" may be read as this. */ ofThis?: boolean; /** An earlier part chose an object: "it" and "that" are that one. */ chose?: ThatOne; /** The actor is somebody the sentence speaks of ("that player may …"), not whom it speaks to. */ apart?: boolean; /** Inside a "for each player". */ each?: boolean; /** Several players were chosen as targets before. */ players?: boolean; /** What "it" would be is several objects: tokens just made, targets just exiled. */ several?: boolean; /** Something was exiled before; `exiledApart`: and another object came in between. */ exiledNow?: boolean; exiledApart?: boolean; }
const TARGETS_MANY = (s: ObjectSpec) => /target/.test(s.quantifier) && isMany(s);
/** "It" said of several: "they gain haste", "exile them". */
const THEM = (w: string) => w
  .replace(/(^|, |: |then |and )it (gains|gets|loses|becomes|attacks|blocks|has|is|can)\b/g, (_, a, v) => (v === 'becomes' ? `${a}each of them becomes` : `${a}they ${({ has: 'have', is: 'are', can: 'can' } as Record<string, string>)[v] ?? UNTHIRD(v)}`))
  .replace(/ on it if it's an? (\w+)/g, ' on each $1').replace(/\bon it\b/g, 'on each of them').replace(/\b(untap|tap|exile|sacrifice|destroy|goad|put|return) it\b/g, '$1 them').replace(/under its owner's control/, "under their owners' control").replace(/its owner's hand/, "their owners' hands");
/** "draws" → "draw", "loses" → "lose", "may" as it is. */
const UNTHIRD = (v: string) => (/(sh|ch|x|ss)es$/.test(v) ? v.slice(0, -2) : /[^aeiou]ies$/.test(v) ? v.replace(/ies$/, 'y') : /[^s]s$/.test(v) ? v.slice(0, -1) : v);

/** Effects after which "it" / "that card" is a new object nobody knows while the words are said. */
const NEW_THAT = new Set(['choose', 'reveal', 'dig', 'look_at', 'search_library', 'create_token', 'mill', 'draw', 'reveal_until', 'impulse', 'surveil', 'scry']);
const NEW_THAT_ACTIONS = new Set(['manifest', 'manifest dread', 'cloak', 'discover', 'amass', 'populate']);
/** Effects that leave the numbers an engine reads off the table as they were. */
const LEAVES_NUMBERS = new Set(['choose', 'scry', 'surveil', 'tap', 'untap', 'target', 'look_at', 'reveal', 'grant', 'gain_life', 'lose_life', 'add_mana', 'shuffle']);

/** One effect after the other, as one sentence: "draw 2 cards, then discard 1 card". */
export function effectsWords(effects: Effect[] | undefined, env: WordsEnv = {}): string {
  return sequence(effects, { ...env, fresh: false, stale: false });
}

function sequence(effects: Effect[] | undefined, st: WordsState): string {
  let out = '';
  let left = '';
  for (const [k, given] of (effects ?? []).entries()) {
    let w: string;
    // "Reveal the top X cards. You may cast one of them. Put the rest on the bottom": the rest is said last, as it happens.
    const next = effects![k + 1];
    const e = given.kind === 'dig' && !given.take && given.rest && next?.kind === 'cast_free' && next.what.quantifier === 'one_of_those' ? { ...given, rest: undefined } as unknown as Effect : given;
    if (e !== given) left = `, then put the rest ${(given as { rest?: string }).rest === 'bottom_random' ? 'on the bottom in a random order' : String((given as { rest?: string }).rest).replace(/_/g, ' ')}`;
    try { w = say(e, st); } catch { w = e.kind.replace(/_/g, ' '); }
    if (NEW_THAT.has(e.kind) || (e.kind === 'move' && e.from === 'library') || (e.kind === 'keyword_action' && NEW_THAT_ACTIONS.has(e.name)) || ('what' in e && e.what && typeof e.what === 'object' && UNCHOSEN.has((e.what as ObjectSpec).quantifier))) st.fresh = true;
    if (!LEAVES_NUMBERS.has(e.kind)) st.stale = true;
    if (!w) continue;
    // "Any number of target opponents. … creatures those opponents control"; "exile two target permanents. … return them".
    if (st.players) w = w.replace(/\btarget player controls\b/g, 'those opponents control');
    if (st.several) w = THEM(w);
    // ("Ana creates a Treasure token, then you create one": after somebody else's part, whose this one is gets said.)
    if (st.you && out && 'who' in e && e.who === st.actor && st.actor !== 'you' && !st.apart && out.split(', then ').pop()!.startsWith(`${st.you} `)) w = `you ${w}`;
    if (e.kind === 'target' && e.anyNumber) st.players = true;
    const target = 'what' in e && e.what && typeof e.what === 'object' ? (e.what as ObjectSpec) : undefined;
    if (target && target.quantifier !== 'that') { st.ofThis = target.quantifier === 'this'; if (!st.ofThis) st.chose = chosenOne(e); } else if (NEW_THAT.has(e.kind)) { st.ofThis = false; st.chose = chosenOne(e); }
    if (e.kind === 'create_token') st.several = e.amount !== 1 && e.amount !== undefined;
    else if (target ? target.quantifier !== 'that' && target.quantifier !== 'this' : NEW_THAT.has(e.kind) && e.kind !== 'draw' && e.kind !== 'scry' && e.kind !== 'surveil') st.several = !!target && TARGETS_MANY(target);
    if (e.kind === 'exile' || e.kind === 'impulse' || e.kind === 'reveal_until') { st.exiledNow = true; st.exiledApart = false; } else if (st.exiledNow && NEW_THAT.has(e.kind)) st.exiledApart = true;
    st.last = e.kind;
    out += !out ? w : /^(if|when) you (do|don't)\b/.test(w) ? `; ${w}` : `, then ${w}`;
    if (left && e === given) { out += left; left = ''; }
  }
  return out;
}
/**
 * The effects behind `effectsWords`, for a phone that says them in its own language (rules/stack/ask.ts): with the
 * numbers known now where the words have them, and for how many of them "it" is still the object `env.it` names.
 */
export function effectsData(effects: Effect[], env: WordsEnv = {}): { effects: Effect[]; fresh: number } {
  const st: WordsState = { ...env, fresh: false, stale: false };
  let fresh = 0;
  const out = effects.map((e) => {
    // (An effect with effects of its own keeps its numbers in words: they are known only one inner effect at a time.)
    const said = st.known && !st.fresh && !st.stale && !HOLDS.has(e.kind) ? st.known(e) : e;
    if (!st.fresh) fresh++;
    sequence([e], st);
    return said;
  });
  return { effects: out, fresh };
}
const HOLDS = new Set(['may', 'if', 'for_each', 'delayed', 'reflexive', 'repeat', 'choose_one', 'piles', 'choose_modes', 'unparsed']);
/** Objects picked only as the effect happens. */
const UNCHOSEN = new Set<string>(['a', 'chosen', 'up_to', 'any_number', 'one_or_more', 'another', 'one_of_those']);

/** What an effect does, in a few words, for "do it?" questions and the options of a choice ("put a creature card onto the battlefield"). */
export function effectWords(e: Effect): string {
  return say(e, { fresh: false, stale: false });
}

function say(raw: Effect, st: WordsState): string {
  // Effects with effects of their own: each inner one is said with what is known by then.
  const all = (list: Effect[] | undefined, over: Partial<WordsState> = {}) => {
    const inner: WordsState = { ...st, ...over };
    const w = sequence(list, inner);
    if (inner.fresh) st.fresh = true;
    if (inner.stale) st.stale = true;
    return w;
  };
  const blind = { known: undefined, it: undefined };
  const addressed = st.actor ?? 'you';
  /** "draw" for the player addressed, "each opponent draws" for others. */
  const by = (who: unknown, verb: string) => ((who ?? 'you') === addressed ? verb : (who ?? 'you') === 'you' ? (st.you ? `${st.you} ${third(verb)}` : `you ${verb}`) : `${whoWords(who)} ${third(verb)}`);
  const mayDo = (who: unknown) => ((who ?? 'you') === addressed ? 'you may' : `${(who ?? 'you') === 'you' && st.you ? st.you : whoWords(who)} may`);
  const possessive = (who: unknown) => ((who ?? 'you') === addressed ? (st.apart ? 'their' : 'your') : (who ?? 'you') === 'you' && st.you ? `${st.you}'s` : 'their');

  switch (raw.kind) {
    case 'may': {
      const you = raw.who === addressed ? 'you' : 'they';
      const inner = { actor: raw.who, apart: raw.who === addressed ? st.apart : true };
      // ("If they do, they draw a card": the one who may, and nobody else, is "they" from here on.)
      const theirs = (w: string) => (you === 'they' && raw.who !== 'you' ? w.split(`${whoWords(raw.who)} `).map((part, k) => (k ? `they ${part.replace(/^(\w+)/, (v) => UNTHIRD(v))}` : part)).join('') : w);
      // (Said to another player: "Ana may put a creature card from their hand …", never "your hand".)
      const own = (w: string) => ((raw.who ?? 'you') === 'you' && addressed !== 'you' && st.you ? w.replace(/\byour (hand|graveyard|library)\b/g, 'their $1').replace(/\byou control\b/g, 'they control') : w);
      return `${mayDo(raw.who)}${raw.oncePerTurn ? ', once each turn,' : ''} ${own(all(raw.effects, inner)).replace(/^you may /, '').replace(/^you /, 'have you ').replace(/^this becomes (.*?)(?: and loses (.*?))?(?: and gains (.*))?$/, (_, a, b, c) => `have this become ${a}${b ? ` and lose ${b}` : ''}${c ? ` and gain ${c}` : ''}`).replace(/^((?:another|up to one|each|that|target)\b.*?) fights /, 'have $1 fight ')}${raw.ifDo?.length ? `; ${raw.ifDo.length === 1 && raw.ifDo[0].kind === 'reflexive' ? '' : `if ${you} do, `}${theirs(all(raw.ifDo))}` : ''}${raw.ifNot?.length ? `; if ${you} don't, ${all(raw.ifNot)}` : ''}`;
    }
    // "If its mana value is at most 3, return it to the battlefield; otherwise return it to your hand."
    case 'if': {
      const c = typeof raw.condition === 'object' ? raw.condition.kind : '';
      const cond = c === 'did' ? (st.each ? 'if that player did' : 'if you do') : c === 'did_not' ? (st.each ? "if that player didn't" : "if you don't") : `if ${conditionWords(raw.condition).replace(/ was put there this way$/, st.last === 'mill' ? ' was milled this way' : st.last === 'bounce' ? ' was returned this way' : ' was put there this way')}`;
      return `${cond}, ${all(raw.then) || 'nothing'}${raw.else?.length ? `; otherwise ${all(raw.else)}` : ''}`;
    }
    case 'for_each': return `for each ${typeof raw.of === 'object' ? (raw.of.quantifier === 'that' || raw.of.quantifier === 'chosen_this_way' ? 'of them' : specWords({ ...raw.of, quantifier: 'a', count: undefined }).replace(/^an? /, '')) : whoWords(raw.of).replace(/^each /, '')}: ${all(raw.effects, { ...blind, ...(typeof raw.of === 'string' && raw.of !== 'you' ? { each: true } : {}) })}`;
    // (It is about the card this very resolution exiled, not everything exiled with this.)
    // ("When you next cast …": once, not every time.)
    case 'delayed': { const w = all(raw.effects, blind); return `${raw.event.on === 'cast' && !raw.repeatsUntil ? whenWords(raw.event as Record<string, unknown>, false).replace(/^when (\S+(?: \S+)*?) casts? /, (m) => m.replace(/^when /, 'the next time ')) : whenWords(raw.event as Record<string, unknown>, !!raw.repeatsUntil)}${lastsWords(raw.repeatsUntil ?? raw.expires)}, ${raw.holdsExiled ? w.replace(/each card(?: you own)?(?: in exile)? exiled with this/, 'the exiled card') : w}`; }
    // ("That many" in it is the number its own words give: "the number of nonland cards discarded this way".)
    case 'reflexive': { const w = all(raw.effects, blind); const { amount: n, each: one } = raw as { amount?: Amount; each?: ObjectSpec }; return `${one ? `when you create ${specWords({ ...one, quantifier: 'a' })} this way` : 'when you do'}, ${n === undefined ? w : w.replace(/, where X is that (?:much|number)\b/, whereIs('X', n))}`; }
    case 'repeat': return `do this ${raw.times === 'X' || typeof raw.times === 'number' ? `${raw.times} times` : `X times, where X is ${amountWords(raw.times)}`}: ${all(raw.effects, blind)}`;
    case 'piles': return `${by(raw.by, 'separate')} ${specWords(raw.what)} into two piles, then ${by(raw.who, 'choose')} one: ${all(raw.chosen, { actor: raw.who })}${raw.rest?.length ? `; with the other: ${all(raw.rest, { actor: raw.who })}` : ''}`;
    case 'choose_one': return `${by(raw.who, 'choose')} one: ${raw.options.map((o) => { const alone = o.every((x) => !('who' in x) || (x.who ?? 'you') === raw.who); return all(o, alone ? { actor: raw.who, apart: raw.who === addressed ? st.apart : true } : {}); }).join(' / ')}`;
    case 'choose_modes': return `choose ${raw.min === raw.max ? raw.min : `${raw.min} to ${raw.max}`} of${raw.repeat ? ' (the same one may be chosen again)' : ''}${raw.notChosenThisTurn ? " (not one chosen before this turn)" : raw.notChosenBefore ? " that hasn't been chosen" : ''}${raw.allIf ? ` (or ${raw.minIf !== undefined ? "any number" : "all"} of them if ${conditionWords(raw.allIf)})` : ''}: ${optionWords(null, raw.modes).map((w, k) => (raw.modeCosts?.[k] ? `${raw.modeCosts[k]}: ${w}` : w)).join(' / ')}`;
    // "Pay 4 life, or put it on top of your library".
    case 'unless_pays': return `${all([{ kind: 'pay', who: raw.who, costs: raw.costs } as Effect])}, or ${all(raw.effects)}`;
    case 'unparsed': return String(raw.text ?? 'what the card says');
    default:
  }

  const now = st.known && !st.fresh && !st.stale ? st.known(raw) : raw;
  // (Once an earlier part chose an object, "that" is that one.)
  const e = speaksOfAnother(now) || st.ofThis ? namesThat(now, st.chose ?? st.that) : now;
  /** Where the cards that weren't taken go. */
  const rest = (to: string | undefined, them = 'the rest') => {
    const where = ({ bottom_any_order: 'on the bottom in any order', bottom_random: 'on the bottom in a random order', top_any_order: 'back on top in any order', graveyard: 'into the graveyard', exile: 'into exile', hand: 'into the hand' } as Record<string, string>)[to ?? ''];
    if (them === 'it' || them === 'them') return !where ? (to === 'shuffle' ? ', then shuffle' : '') : /^back/.test(where) ? ` and put ${them} ${where}` : ` (what is left goes ${where})`;
    return where ? ` and ${them} ${where}` : to === 'shuffle' ? ', then shuffle' : '';
  };
  const words = ((): string => {
    const x = e as { kind: string } & Record<string, unknown>;
    const spec = x.what && typeof x.what === 'object' ? (x.what as ObjectSpec) : undefined;
    const what = spec ? specWords(spec) : '';
    const does = (verb: string) => `${what} ${spec && isMany(spec) ? verb : third(verb)}`;
    switch (e.kind) {
      case 'move': {
        const from = e.what.zone ?? e.from;
        const it = e.what.quantifier === 'that' && from === 'exile' && st.exiledApart ? 'the exiled card' : specWords(from ? { ...e.what, zone: from, ...(e.what.controller || e.what.owner || e.optional === undefined ? {} : {}) } : e.what);
        const to = e.to === 'battlefield' ? 'onto the battlefield' : e.to === 'hand' ? (e.what.controller === 'you' || e.what.owner === 'you' || from === 'library' ? 'into your hand' : isMany(e.what) ? "into their owners' hands" : "into its owner's hand") : e.to === 'library_bottom' ? "on the bottom of its owner's library" : e.nthFromTop && e.nthFromTop > 1 && (e.to === 'library_top' || e.to === 'library') ? `into its owner's library ${ordinalWord(e.nthFromTop)} from the top` : e.to === 'library_top' ? "on top of its owner's library" : e.to === 'command' ? 'into the command zone' : `into the ${String(e.to).replace(/_/g, ' ')}`;
        const mine = e.what.controller === 'you' || e.what.owner === 'you';
        const under = e.to !== 'battlefield' || !e.underControlOf || mine ? '' : e.underControlOf === 'you' ? ' under your control' : ` under ${['its_owner', 'owner_of_target'].includes(String(e.underControlOf)) ? "its owner's" : whose(e.underControlOf)} control`;
        return `${e.optional ? 'you may ' : ''}put ${it} ${e.to === 'exile' ? 'into exile' : to}${stateWords(e)}${e.attacking ? `${e.tapped ? ' and' : ''} attacking` : ''}${under}${e.withCounters ? ` with ${countersOn(e.withCounters)}` : ''}`;
      }
      case 'draw': case 'mill': { const [c, w] = countOfThings(e.amount, 'card'); return `${by(e.who, e.kind)} ${c}${w}`; }
      case 'discard': {
        if (e.amount === 'hand') return `${by(e.who, 'discard')} ${possessive(e.who)} hand`;
        const [c, w] = countOfThings(e.amount, 'card');
        return `${by(e.who, 'discard')} ${c}${e.random ? ' at random' : ''}${w}`;
      }
      case 'scry': case 'surveil': return `${by(e.who, e.kind)} ${plainAmount(e.amount) ? String(e.amount) : `X${whereIs('X', e.amount)}`}`;
      case 'gain_life': case 'lose_life': { const [c, w] = countOfThings(e.amount, 'life', true); return `${by(e.who, e.kind === 'gain_life' ? 'gain' : 'lose')} ${c}${w}`; }
      case 'set_life': return `${(e.who ?? 'you') === addressed ? 'your' : whose(e.who)} life total becomes ${amountWords(e.amount)}`;
      case 'sacrifice': return `${by(e.who, 'sacrifice')} ${e.what.quantifier === 'each' || e.what.quantifier === 'another_each' ? 'all ' : ''}${specWords({ ...e.what, controller: e.what.controller === 'you' && (e.who ?? 'you') !== 'you' ? undefined : e.what.controller }, e.what.quantifier === 'each' || e.what.quantifier === 'another_each')}`;
      case 'sacrifice_rest': return `${by(e.who, 'keep')} ${e.keep.map((k) => specWords({ ...k, controller: undefined })).join(' and ')}, then ${(e.who ?? 'you') === addressed ? 'sacrifice' : 'sacrifices'} all other ${specWords({ ...e.among, controller: undefined }, true)}`;
      case 'destroy': return `destroy ${what}${e.random ? ' (one at random)' : ''}${e.noRegenerate ? " (it can't be regenerated)" : ''}`;
      case 'exile': return `exile ${what}${e.faceDown ? ' face down' : ''}${e.until === 'source_leaves' ? ' until this leaves the battlefield' : typeof e.until === 'object' ? ` until ${specWords(e.until.leaves)} leaves the battlefield` : e.until === 'next_end_step' ? ' until the next end step' : ''}`;
      case 'bounce': return `return ${what} to ${e.to === 'hand' ? "its owner's hand" : `the ${String(e.to).replace('library_', '')} of its owner's library`}`;
      case 'tap': case 'untap': case 'regenerate': case 'transform': return `${e.kind} ${what}`;
      case 'phase_out': return `${does('phase')} out`;
      case 'join_attack': return `${what} becomes an attacking creature, attacking ${e.whom === 'that_player' ? 'that player' : 'a player of your choice'}`;
      case 'turn_face_up': return `turn ${what} face up`;
      case 'turn_face_down': return `turn ${what} face down`;
      case 'counter_spell': return `counter ${what}`;
      case 'copy_spell': return `${(e.who ?? 'you') === 'you' ? 'copy' : by(e.who, 'copy')} ${e.what.quantifier === 'that' && e.what.noun === 'ability' ? (st.it && !st.fresh ? 'the triggered ability of it' : 'that ability') : what}${e.times !== undefined && e.times !== 1 ? (plainAmount(e.times) ? ` ${String(e.times)} times` : ` X times${whereIs('X', e.times)}`) : ''}${e.exceptions ? `, except the copy ${exceptionWords(e.exceptions)}` : ''}${e.newTargets ? ' (you may choose new targets for the copy)' : ''}`;
      case 'change_targets': if (e.what.singleTarget) { const w = specWords({ ...e.what, singleTarget: undefined }); return `change the target of ${w} with a single target${e.to ? ` to ${specWords(e.to)}` : ''}`; } return e.to ? `change the target of ${what} to ${specWords(e.to)}` : `choose new targets for ${what}`;
      case 'reselect_attack_target': return `choose which player or planeswalker ${what} ${isMany(e.what) ? 'attack' : 'attacks'}`;
      case 'target': return `choose ${e.anyNumber ? `any number of ${whoWords(e.who)}s` : e.upTo ? `up to ${e.upTo} ${whoWords(e.who)}s` : whoWords(e.who)}`;
      case 'cast_now': return `${mayDo(e.who)} cast ${what} now, paying its costs${e.exileAfter ? ' (it is exiled instead of going to a graveyard)' : ''}${e.then?.length ? `; if ${(e.who ?? 'you') === addressed ? 'you' : 'they'} do, ${all(e.then)}` : ''}`;
      case 'gain_control': return `${by('you', 'gain')} control of ${what}${lastsWords(e.duration)}`;
      case 'trade_for_card': return `the controller of ${specWords(e.a)} sacrifices it and returns ${specWords(e.b)} to the battlefield`;
      case 'exchange_control': return `exchange control of ${specWords(e.a)} and ${specWords(e.b)}`;
      case 'exchange_life': if (e.who === 'target_player' && e.with === 'target_player') return 'two target players exchange life totals'; return `exchange ${(e.who ?? 'you') === addressed ? 'your' : whose(e.who)} life total with ${typeof e.with === 'object' ? `${specWords(e.with)}'s toughness` : whose(e.with)}`;
      case 'pump': return `${does('get')} ${sizeChange(e.power, e.toughness).replace(/(, where .*)?$/, (w) => `${lastsWords(e.duration)}${w}`)}`;
      case 'grant': {
        const gains = [...(e.keywords ?? []), ...(e.abilities ?? []).map(gainedWords)].join(', ');
        const loses = e.removeAll ? (gains ? 'all other abilities' : 'all abilities') : e.remove?.join(', ');
        // (Backup, 702.165a: "if that's another creature": nothing is gained by the source itself.)
        return `${e.what.quantifier === 'that' && e.what.notThis ? "if it's another creature, " : ''}${does(gains || !loses ? 'gain' : 'lose')} ${gains || (loses ? loses : 'an ability')}${gains && loses ? ` and ${isMany(e.what) ? 'lose' : 'loses'} ${loses}` : ''}${lastsWords(e.duration)}${e.whileCounter ? ` for as long as it has a ${e.whileCounter} counter on it` : ''}`;
      }
      case 'grant_player': return `${by(e.who, 'gain')} ${(e.keywords ?? []).join(', ')}${lastsWords(e.duration)}`;
      case 'create_token': return `${by(e.who, 'create')} ${tokenWords(e.token, e.amount)}`;
      case 'add_counters': {
        const [c, w] = countOfThings(e.amount, `${e.counter} counter`);
        const n = e.amount === 1 ? an(`${e.counter} counter`) : c;
        return e.distribute ? `distribute ${n} among ${what}${w}` : `put ${n} on ${typeof e.what === 'string' ? whoWords(e.what) : what}${w}`;
      }
      case 'remove_counters': {
        const kind = e.counter === 'any' ? 'counter' : `${e.counter} counter`;
        if (e.amount === 'all' || e.amount === 'any_number') return `remove ${e.amount === 'all' ? 'all' : 'any number of'} ${kind}s from ${what}`;
        const [c, w] = countOfThings(e.amount, kind);
        return `remove ${c} from ${what}${w}`;
      }
      case 'move_counters': {
        const kind = e.counter === 'any' ? 'counter' : `${e.counter} counter`;
        const [c, w] = e.amount === 'all' || e.amount === 'any_number' ? [`${e.amount === 'all' ? 'all' : 'any number of'} ${kind}s`, ''] : countOfThings(e.amount, kind);
        return `move ${c} from ${specWords(e.from)} onto ${e.amount === 'any_number' && ['a', 'another', 'chosen'].includes(e.to.quantifier) && (e.to.count ?? 1) === 1 ? `${e.to.quantifier === 'another' || e.to.notThis ? 'any other ' : 'any '}${specWords({ ...e.to, quantifier: 'a', notThis: undefined }, true)}` : specWords(e.to)}${w}`;
      }
      case 'random_counter': return `put a counter of a kind it doesn't have, chosen at random (${e.among.join(', ')}), on ${what}`;
      case 'double': {
        const of = typeof e.of === 'string' ? whose(e.of) : '';
        const on = typeof e.of === 'string' ? '' : specWords(e.of);
        if (e.what === 'counters') return `double the number of ${e.counter && e.counter !== 'any' ? `${e.counter} ` : ''}counters on ${on || whoWords(e.of)}`;
        if (e.what === 'life') return `double ${of} life total`;
        if (e.what === 'mana') return `double ${of} unspent mana`;
        const pt = e.what === 'power' ? 'power' : 'power and toughness';
        return typeof e.of === 'object' && e.of.quantifier === 'that' ? `double its ${pt}${lastsWords(e.duration)}` : `double the ${pt} of ${on || whoWords(e.of)}${lastsWords(e.duration)}`;
      }
      case 'damage': {
        const to = typeof e.to === 'object' ? specWords(e.to) : e.divided ? (typeof e.targets === 'number' && e.targets > 1 ? `${['one', 'two', 'three', 'four', 'five'].slice(0, e.targets).join(', ').replace(/, (\w+)$/, ' or $1')} targets` : e.targets ? `up to ${String(e.targets)} targets` : 'any number of targets') : (e.targets ?? 1) > 1 ? `${e.upTo ? 'up to ' : ''}${e.targets} targets` : e.to === addressed && addressed !== 'you' && !st.apart ? 'you' : whoWords(e.to);
        const [c, w] = countOfThings(e.amount, 'damage', true);
        return `${e.source && e.source.quantifier !== 'this' ? `${specWords(e.source)} deals` : 'deal'} ${c}${e.divided ? ' divided as you choose among' : typeof e.to !== 'object' && typeof e.targets === 'number' && e.targets > 1 ? ' to each of' : ' to'} ${to}${w}${e.exileIfWouldDie ? '; if it would die this turn, exile it instead' : ''}${e.unpreventable ? " (it can't be prevented)" : ''}`;
      }
      case 'prevent_damage': if (e.next) return `the next time ${e.from ? specWords(e.from.quantifier === 'chosen' ? { ...e.from, quantifier: 'a', noun: e.from.noun ?? 'object' } : e.from).replace(/\ban? object\b/, 'a source') : 'a source'}${e.from?.quantifier === 'chosen' ? ' of your choice' : ''} would deal ${e.combatOnly ? 'combat ' : ''}damage${e.to ? ` to ${typeof e.to === 'string' ? whoWords(e.to) : specWords(e.to)}` : ''}${lastsWords(e.duration)}, prevent that damage${e.then?.length ? `, then ${all(e.then)}` : ''}`; return `prevent ${e.amount === 'all' ? 'all' : `the next ${amountWords(e.amount)}`} ${e.combatOnly ? 'combat ' : e.noncombatOnly ? 'noncombat ' : ''}damage${e.from ? ` ${specWords(e.from)} would deal` : ''}${e.to ? ` to ${typeof e.to === 'string' ? whoWords(e.to) : specWords(e.to)}` : ''}${lastsWords(e.duration)}${e.then?.length ? `; each time, ${all(e.then)}` : ''}`;
      case 'exile_if_dies': return `exile ${what} instead if it would ${e.leaves ? 'leave the battlefield' : 'die'}${lastsWords(e.duration)}`;
      case 'multiply_damage': return `damage dealt to ${whoWords(e.who)}${e.permanentsToo ? ' and permanents they control' : ''} is multiplied by ${e.factor}${lastsWords(e.duration)}`;
      // (A card in a library has no controller, 108.4: "a basic land card", never "a basic land you control".)
      case 'search_library': {
        const n = typeof e.what.count === 'number' ? e.what.count : 1;
        const many = n > 1 || e.what.quantifier === 'any_number' || e.countAmount !== undefined;
        const card = e.what.quantifier === 'that' ? 'it' : `${cardWords(e.what, many)}${e.what.totalManaValue ? ` with total mana value ${compareWords(e.what.totalManaValue.op, amountWords(e.what.totalManaValue.value))}` : ''}`;
        const count = e.what.quantifier === 'any_number' ? 'any number of ' : e.countAmount !== undefined ? 'up to X ' : n > 1 ? `${e.upTo ? 'up to ' : ''}${n} ` : '';
        const zoneTo = (z: string) => (z === 'battlefield' ? 'onto the battlefield' : z === 'library_top' ? 'on top' : z === 'exile' ? 'into exile' : `into ${possessive(e.who)} ${z}`);
        const dest = e.restTo ? ` and put one ${zoneTo(e.to)}${e.tapped ? ' tapped' : ''} and the ${n > 2 ? 'rest' : 'other'} ${zoneTo(e.restTo)}` : e.to === 'battlefield' ? ` and put ${many ? 'them' : 'it'} onto the battlefield${e.tapped ? ' tapped' : ''}` : e.to === 'hand' ? ` and put ${many ? 'them' : 'it'} into ${possessive(e.who)} hand` : e.to === 'graveyard' ? ` and put ${many ? 'them' : 'it'} into ${possessive(e.who)} graveyard` : e.to === 'library_top' ? ` and put ${many ? 'them' : 'it'} on top` : '';
        const or = e.orTo ? ` and put it ${e.orTo.to === 'battlefield' ? `onto the battlefield${e.orTo.tapped ? ' tapped' : ''}` : `into ${possessive(e.who)} ${e.orTo.to}`} if it's ${cardWords({ ...e.orTo.what, quantifier: 'a', noun: 'card' })}, otherwise into ${possessive(e.who)} ${e.to}` : '';
        const zones = ['library', ...(e.alsoFrom ?? [])].join(' and/or ');
        const doer = by(e.who, 'search'), other = !e.optional && doer !== 'search' && doer !== 'you search'; // ("Ana searches their library for a land card and puts it …")
        // (Shown to everyone on the way, when the card says so, 701.23e.)
        const shown = e.reveal ? ` and reveal ${many ? 'them' : 'it'}` : '';
        const goes = or || dest, rest = shown && goes ? `, reveal ${many ? 'them' : 'it'}${goes}` : shown || goes;
        return `${e.optional ? `${mayDo(e.who)} search` : doer} ${other ? 'their' : possessive(e.who)} ${zones} for ${count}${card}${other ? rest.replace(/ and put /, ' and puts ').replace(/( and|,) reveal /, '$1 reveals ').replace(/\b\S+'s (?=hand|library|graveyard)/g, 'their ') : rest}${e.countAmount !== undefined ? whereIs('X', e.countAmount) : ''}`;
      }
      case 'shuffle': return e.what || e.zones?.length ? `${by(e.who, 'shuffle')} ${[...(e.what ? [what] : []), ...(e.zones?.length ? [`${possessive(e.who)} ${e.zones.join(' and ')}`] : [])].join(' and ')} into ${e.who === 'you' || e.zones?.length ? possessive(e.who) : "its owner's"} library` : by(e.who, 'shuffle');
      case 'return_from_graveyard': {
        const it = e.what.quantifier === 'this' || e.what.quantifier === 'that' || e.what.quantifier === 'one_of_those' || / from .*graveyards?\b/.test(what) ? what : `${what} from a graveyard`;
        // (Whose graveyard: its owner's, who needn't be the one the ability is of, 400.3.)
        const from = e.what.quantifier === 'this' ? ' from the graveyard' : '';
        return `return ${it}${from} to ${e.to === 'battlefield' ? 'the battlefield' : e.to === 'hand' ? (anyGraveyard(e.what) || e.what.quantifier === 'this' || e.what.quantifier === 'that' ? `${isMany(e.what) ? 'their owners\'' : 'its owner\'s'} hand` : 'your hand') : `your ${String(e.to)}`}${stateWords(e)}${e.to !== 'battlefield' || !e.underControlOf || (e.what.quantifier === 'this' && e.underControlOf === 'you') || e.what.controller === 'you' || e.what.owner === 'you' ? '' : e.underControlOf === 'you' ? ' under your control' : e.underControlOf === 'its_owner' || e.underControlOf === 'owner_of_target' ? ` under ${isMany(e.what) ? "their owners'" : "its owner's"} control` : ` under ${whose(e.underControlOf)} control`}`;
      }
      case 'add_mana': {
        const lasts = e.persists === 'end_of_turn' ? " (it isn't lost as steps and phases end this turn)" : e.persists === 'this_combat' ? " (it isn't lost as steps end this combat)" : '';
        const only = e.spendOn?.length ? ` (only for ${e.spendOn.map((x) => specWords(x, true)).join(' or ')})` : e.spendOnly ? ` (only ${e.spendOnly})` : '';
        const more = `${only}${lasts}`;
        const made = (e.choice === 'any_combination' && e.produces?.length ? `mana in any combination of ${orList(e.produces).replace(' or ', ' and/or ')}` : '') || (e.produces ?? []).join(e.choice === 'one_of' ? ' or ' : '') || (e.choice ? `mana (${String(e.choice).replace(/_/g, ' ')})` : 'mana');
        const n = e.amount;
        const head = e.who && e.who !== 'you' ? by(e.who, 'add') : 'add';
        if (n === undefined || n === 1) return `${head} ${made}${more}`;
        // "Add {R}{R}{R}{R}" as the card would write a small number of one symbol; else how many times.
        if (typeof n === 'number' && !e.choice && e.produces?.length && n * e.produces.length <= 10) return `${head} ${made.repeat(n)}${more}`;
        const many = plainAmount(n) ? String(n) : isThatMuch(n) ? 'that many' : letterFor(n);
        if (/^mana in any combination/.test(made)) return `${head} ${isThatMuch(n) ? 'that much' : many} ${made}${plainAmount(n) || isThatMuch(n) ? '' : whereIs(letterFor(n), n)}${more}`;
        return `${head} ${many} times ${made}${plainAmount(n) || isThatMuch(n) ? '' : whereIs(letterFor(n), n)}${more}`;
      }
      case 'keyword_action': {
        // "Suspect one of them": the action with what it is done to.
        const name = e.name.replace(/_/g, ' ');
        // "Exile cards from the top of your library until a legendary nonland card with lesser mana value; you may cast it free."
        if (e.name === 'exile_until_cast') return `exile cards from the top of your library until you exile ${specWords({ ...(e.what ?? { quantifier: 'a', noun: 'card' }), quantifier: 'a', notTypes: ['land', ...((e.what as ObjectSpec | undefined)?.notTypes ?? [])] })} with mana value less than ${amountWords(e.amount)}, then you may cast that card without paying its mana cost (the others go on the bottom in a random order)`;
        if (name === 'earthbend' && e.amount === 1) return `earthbend 1 on ${what || 'target land you control'}`;
        const amount = typeof e.amount === 'number' ? (e.amount !== 1 ? ` ${e.amount}` : '') : e.amount !== undefined ? ' X' : '';
        const where = e.amount !== undefined && !plainAmount(e.amount) ? whereIs('X', e.amount) : '';
        const top = e.what?.position === 'top' || (!e.what && /^(manifest|cloak)$/.test(name));
        const obj = e.what?.zone === 'hand' && /^(manifest|cloak)$/.test(name) ? ` ${amount ? `${amount.trim()} cards` : 'a card'} from ${possessive(e.who)} hand` : top ? ` the top ${amount ? `${amount.trim()} cards` : 'card'} of ${possessive(e.who)} library` : what ? `${(e.param || amount) && name !== 'discover' ? ' on' : ''} ${what}` : '';
        const act = e.who && e.who !== 'you' ? by(e.who, name) : name;
        return `${act}${e.param ? ` ${String(e.param)}` : ''}${top || e.what?.zone === 'hand' ? '' : amount}${obj}${where}${name === 'goad' && e.duration === 'until_your_next_turn' ? '' /* what goading always lasts, 701.15a */ : lastsWords(e.duration)}`;
      }
      case 'attach': return `attach ${what} to ${e.player ? whoWords(e.player) : specWords(e.to) === what ? 'the one chosen before' : specWords(e.to)}`;
      case 'fight': return `${specWords(e.a)} fights ${specWords(e.b)}`;
      case 'trade_blocks': return `${what} trade the creatures they block, if each could block all of the other's`;
      case 'remove_from_combat': return `remove ${what} from combat`;
      case 'extra_turn': return `${by(e.who, 'take')} an extra turn${e.noPowerUp ? ' (power-up abilities can\'t be activated in it)' : ''}`;
      case 'extra_combat': return `there is an additional combat phase${e.thenMainPhase ? ' and main phase' : ''} after this one${e.untap ? ` (untap ${specWords(e.untap)})` : ''}${e.only ? `; only ${specWords({ ...e.only, quantifier: 'each' }, true)} can attack in it` : ''}`;
      case 'must_attack_each_other': return `choose ${e.count} ${whoWords(e.who)}s: the creatures each controls attack the other each combat if able${lastsWords(e.duration)}`;
      case 'extra_land': return `${mayDo(e.who)} play ${e.amount === 1 ? 'an additional land' : `${e.amount} additional lands`}${lastsWords(e.duration)}`;
      case 'end_turn': return 'end the turn';
      case 'end_combat': return 'end the combat phase';
      case 'win_game': return (e.who ?? 'you') === 'you' ? 'you win the game' : `${whoWords(e.who)} wins the game`;
      case 'lose_game': return (e.who ?? 'you') === 'you' ? 'you lose the game' : `${whoWords(e.who)} loses the game`;
      case 'skip': return `${by(e.who, 'skip')} ${possessive(e.who)} next ${e.step === 'turn' ? 'turn' : e.step === 'combat' ? 'combat phase' : `${e.step} step`}`;
      case 'emblem': return `${by(e.who, 'get')} an emblem${e.abilities.length ? ` with ${e.abilities.map(gainedWords).join(' and ')}` : ''}`;
      case 'level_up': return `this becomes level ${e.to}`;
      case 'choose': return `${e.secret ? by(e.who, 'choose').replace(/(chooses?)$/, 'secretly $1') : by(e.who, 'choose')} ${(st.apart && (e.who ?? 'you') === addressed && addressed !== 'you' ? what.replace(/ you control/, ' they control').replace(/ your (hand|graveyard|library)/, ' their $1') : what) || (e.choice === 'object' ? 'one' : an(e.choice.replace(/_/g, ' ')))}`;
      case 'reveal': return `${by(e.who, 'reveal')} ${e.what === 'hand' ? `${possessive(e.who)} hand` : e.what === 'top_of_library' ? `the top card of ${possessive(e.who)} library` : what}`;
      case 'search_player': return `${by(e.who, 'search')} ${whose(e.of)} ${e.zones.join(', ')} for ${e.upTo === 'all' ? 'all' : `up to ${typeof e.upTo === 'number' ? e.upTo : 'that many'}`} ${cardWords(e.what, true)}${e.chosenName ? ' with that name' : ''} and ${e.to === 'exile' ? 'exile them' : `put them into the ${e.to}`}`;
      case 'look_at': return `${by(e.who, 'look')} at ${e.what === 'hand' ? `${whose(e.of ?? e.who)} hand` : e.what === 'top_of_library' ? `the top card of ${whose(e.of ?? e.who)} library` : what}`;
      case 'reveal_until': {
        const [c, w] = countOfThings(e.count ?? 1, 'card');
        const until = e.count === undefined || e.count === 1 ? asCard(e.until) : `${c.replace(/ cards?$/, '')} ${specWords({ ...e.until, zone: undefined }, true)}`;
        const it = e.count === undefined || e.count === 1 ? 'it' : 'them';
        const dest = e.to === 'battlefield' ? `onto the battlefield${e.tapped ? ' tapped' : ''}${e.attacking ? ' and attacking' : ''}` : e.to === 'library_top' ? 'on top' : e.to === 'exile' ? 'into exile' : `into ${possessive(e.who)} ${e.to}`;
        if (e.to === 'exile' && e.rest === 'exile' && !e.optional && (e.count === undefined || e.count === 1)) return `${by(e.who, 'exile')} cards from the top of ${possessive(e.who)} library until ${asCard(e.until)} is exiled`;
        return `${by(e.who, 'reveal')} cards from the top of ${possessive(e.who)} library until ${until} ${e.count === undefined || e.count === 1 ? 'comes' : 'come'} up${e.count === undefined || e.count === 1 ? '' : w}, then ${e.optional ? 'you may ' : ''}put ${it} ${dest}${rest(e.rest, 'the others')}`;
      }
      case 'dig': {
        const [c, w] = countOfThings(e.amount, 'card');
        const top = `${e.reveal ? by(e.who, 'reveal') : `${by(e.who, 'look')} at`} the top ${e.amount === 1 ? 'card' : c} of ${possessive(e.who)} library${w}`;
        if (!e.take) return `${top}${rest(e.rest, e.amount === 1 ? 'it' : 'them')}`;
        const t = e.take;
        const n = t.all && (t.upTo === 'any' || t.what) ? (t.what ? 'every' : 'all') : t.upTo === 'any' ? 'any number of' : t.upTo === 1 ? '' : t.exactly || !t.optional ? String(t.upTo) : `up to ${t.upTo}`;
        const many = t.upTo === 'any' || (typeof t.upTo === 'number' && t.upTo > 1);
        // "Up to one of each kind": never two of a kind.
        if (t.oneOfEach && t.what?.anyTypes && typeof t.upTo === 'number' && t.upTo > 1) {
          const each = t.what.anyTypes.map((x) => `up to one ${asCard({ ...t.what!, anyTypes: undefined, types: [x] }).replace(/^an? /, '')}`);
          return `${top}, then put ${each.join(' and ')} ${t.to === 'battlefield' ? `onto the battlefield${t.tapped ? ' tapped' : ''}` : t.to === 'library_top' ? 'back on top' : t.to === 'exile' ? 'into exile' : `into ${possessive(e.who)} ${t.to}`}${rest(e.rest)}`;
        }
        const thing = t.what ? (many && !t.all ? cardWords(t.what, true) : asCard(t.what)) : many ? 'of them' : 'one of them';
        const picked = !n ? thing : `${n} ${t.what ? thing.replace(/^an? /, '') : 'of them'}`;
        const dest = t.to === 'battlefield' ? `onto the battlefield${t.tapped ? ' tapped' : ''}${t.faceDown ? ' face down' : ''}` : t.to === 'library_top' ? 'back on top' : t.to === 'exile' ? 'into exile' : `into ${possessive(e.who)} ${t.to}`;
        const may = t.optional && !t.all && t.upTo !== 'any' ? 'you may ' : '';
        if (t.as === 'cloak' || t.as === 'manifest') return `${top}, then ${may}${t.as} ${picked}${rest(e.rest)}`;
        // (Shown to everybody as it is taken: said, unless all of them were revealed.)
        return `${top}, then ${may}${t.reveal && !e.reveal ? `reveal ${picked} and put ${many || t.all ? 'them' : 'it'}` : `put ${picked}`} ${dest}${rest(e.rest)}`;
      }
      case 'impulse': {
        const n = e.amount;
        const [c, w] = countOfThings(n, 'card');
        const one = n === 1 && !/^each/.test(String(e.from)), picks = e.limit === 1 || (e.what && ['a', 'chosen'].includes(e.what.quantifier) && !one) ? 1 : 0;
        return `exile the top ${n === 1 ? 'card' : c} of ${whose(e.from)} library${w}${e.faceDown ? ' face down' : ''}; ${mayDo(e.who)} ${e.mode} ${picks === 1 ? (e.what ? `${asCard({ ...e.what, noun: 'card' })} from among them` : 'one of them') : e.what ? `the ${cardWords({ ...e.what, noun: 'card' }, true)} among them` : one ? 'it' : 'them'}${e.free ? ` without paying ${one || picks === 1 ? 'its mana cost' : 'their mana costs'}` : ''}${playWords(e.until)}${e.anyManaType ? `, with mana of any ${e.anyManaType === 'color' ? 'color' : 'type'}` : ''}${e.altCosts?.length ? `, paying ${costsSaid(e.altCosts)} instead of its mana cost` : ''}${e.during !== undefined ? `, only if ${conditionWords(e.during)}` : ''}${e.rest === 'bottom_random' || e.rest === 'bottom_any_order' ? `; the rest go ${e.rest === 'bottom_random' ? 'on the bottom in a random order' : 'on the bottom in any order'}` : ''}`;
      }
      case 'may_play': if (e.limit !== undefined) return `${mayDo(e.who)} ${e.mode} ${e.limit === 1 ? 'one' : e.limit} of ${e.what.exiledWith === 'this' ? `the ${cardWords({ ...e.what, exiledWith: undefined, noun: 'card' }, true)} exiled with this` : 'those cards'}${e.free ? ' without paying its mana cost' : ''}${playWords(e.until)}${e.anyManaType ? `, with mana of any ${e.anyManaType === 'color' ? 'color' : 'type'}` : ''}`; return `${mayDo(e.who)} ${e.mode} ${e.what.quantifier === 'that' && e.what.zone === 'exile' && !e.what.exiledWith && !st.exiledNow ? 'the exiled card' : what}${e.free ? ' without paying its mana cost' : ''}${playWords(e.until)}${e.anyManaType ? `, with mana of any ${e.anyManaType === 'color' ? 'color' : 'type'}` : ''}${e.costChange ? `; it costs ${e.costChange.replace(/^[+-]/, '')} ${/^-/.test(e.costChange) ? 'less' : 'more'}${e.costChangeFor === 'opponent' ? ' if an opponent casts it' : ''}` : ''}${e.during !== undefined ? `, only if ${conditionWords(e.during)}` : ''}`;
      case 'cast_free': return `${e.optional ? mayDo(e.who) : (e.who ?? 'you') === addressed ? '' : mayDo(e.who)} ${e.mode ?? 'cast'} ${what} without paying its mana cost${e.what.quantifier === 'that' && !e.what.exiledWith && (e.what.stat || e.what.notTypes || e.what.types) ? ` if it is ${asCard({ ...e.what, quantifier: 'a', zone: undefined })}` : ''}${e.exileAfter ? ' (it is exiled instead of going to a graveyard)' : ''}`.trim();
      case 'next_spell': return `the next spell ${(e.who ?? 'you') === 'you' ? 'you cast' : `${whoWords(e.who)} casts`} has ${e.keywords.join(', ')}`;
      case 'exile_not_graveyard': return `exile ${specWords({ ...e.what, owner: undefined })} instead if it would be put into ${e.what.owner === 'you' ? 'your' : e.what.owner === 'opponent' ? "an opponent's" : 'a'} graveyard${lastsWords(e.duration)}`;
      case 'enter_tapped': return `${specWords(e.what)} enter tapped${lastsWords(e.duration)}`;
      case 'flip_coins': return `${e.players.map((w) => whoWords(w)).join(' and ')} each flip a coin; for each whose coin comes up tails, ${all(e.tails)}${e.untilAllHeads ? '; repeat until every coin comes up heads at once' : ''}`;
      case 'roll_die': return `${by(e.who, 'roll')} a d${e.sides}`;
      // "This can't be blocked except by creatures with haste this turn" (Gingerbrute): the exception is part of the rule.
      // ("Doesn't untap during that step": something else may still untap it before.)
      case 'rule': if (e.rule.kind === 'cant' && e.rule.action === 'untap' && e.duration === 'until_controllers_next_untap' && !e.next) return `${ruleWords(e.rule).replace(/ (?:can't|doesn't|don't) untap.*$/, (w) => (/don't/.test(w) ? " don't untap" : " doesn't untap"))} during its controller's next untap step`; return `${e.next ? 'the next one this turn: ' : ''}${ruleWords(e.rule, e.duration === 'this_combat')}${e.rule.kind === 'must' && e.duration === 'this_combat' ? '' : lastsWords(e.duration)}`;
      case 'becomes': {
        // (Only its size: the base one, 613.4b; counters and other changes still apply to it.)
        if (e.power !== undefined && e.toughness !== undefined && !e.copyOf && !e.name && !e.loseAbilities && !e.abilities?.length && !e.keywords?.length && !['setTypes', 'addTypes', 'setSubtypes', 'addSubtypes', 'setSupertypes', 'colors', 'addColors'].some((f) => f in e)) return ruleWords({ kind: 'set_pt', what: e.what, power: e.power, toughness: e.toughness } as never).replace(/(, where .*)?$/, (w) => `${lastsWords(e.duration)}${w}`);
        const now = becomesWords(e);
        const landToo = !!e.addSubtypes && !e.addSubtypes.length && !!e.loseAbilities;
        const lasts = e.whileCounter ? ` for as long as it has ${an(`${e.whileCounter} counter`)} on it` : lastsWords(e.duration);
        return `${now ? `${does('become')} ${now}` : ''}${e.loseAbilities ? `${now ? ' and' : what} ${isMany(e.what) ? 'lose' : 'loses'} all ${landToo ? 'land types and ' : ''}${e.abilities?.length ? 'other ' : ''}abilities` : ''}${e.abilities?.length ? `${now || e.loseAbilities ? ' and' : what} ${isMany(e.what) ? 'gain' : 'gains'} ${e.abilities.map(gainedWords).join(' and ')}` : ''}${now || e.loseAbilities || e.abilities?.length ? '' : `${does('change')}`}${/, where X is /.test(now) && !e.loseAbilities && !e.abilities?.length ? '' : lasts}`;
      }
      // "Pay {2}", "sacrifice a creature or discard 1 card"; of somebody else: "each opponent sacrifices a creature".
      case 'pay': {
        const told = e.costs.map((c) => (c.kind === 'one_of' ? c.options.map((o) => costsSaid(o, true)).join(' or ') : costsSaid([c], true))).join(' and ');
        const me = (e.who ?? 'you') === addressed;
        return me ? told : `${by(e.who, '').trim().replace(/ s$/, '')} ${told.replace(/(^| or | and )(pay|discard|sacrifice|exile|return|tap|untap|put|mill|reveal|behold|remove|choose)\b/g, (_, a, v) => `${a}${third(v)}`)}`;
      }
      default: return x.kind.replace(/_/g, ' ');
    }
  })();
  // Said to somebody else ("if you don't: Ana may put a creature card from Ana's hand …"): "your" things are the ability's controller's.
  const named = st.you && st.actor && st.actor !== 'you' && !st.apart && ((e as { who?: Who }).who ?? 'you') === 'you' && !['draw', 'may'].includes(e.kind)
    ? words.replace(/\byour (hand|graveyard|library)\b/g, `${st.you}'s $1`).replace(/\byou control\b/g, `${st.you} controls`) : words;
  // … and the player it is said to is "you": "gain control of a creature you control", "that player's graveyard" is yours.
  const them = st.actor && st.actor !== 'you' && !st.apart && !st.each ? whoWords(st.actor) : '';
  const mine = them ? named.split(`${them} controls`).join('you control').split(`${them}'s `).join('your ').split(`attacking ${them === 'the defending player' ? 'that player' : them}`).join('attacking you') : named;
  return st.it && !st.fresh ? st.it(mine) : mine;
}

/** "a creature card", "a land card with mana value 2 or less", many: "creature cards": cards looked for or revealed (no controller, 108.4). */
export function cardWords(s: ObjectSpec, many = false): string {
  const w = specWords({ ...s, quantifier: 'a', controller: undefined, owner: undefined, zone: undefined, count: undefined, countAmount: undefined, totalManaValue: undefined, ...(s.noun === 'permanent' || !s.noun ? { noun: 'card' as const } : {}) }, many);
  return s.noun === 'permanent' && !s.types?.length && !s.anyTypes?.length ? w.replace(/\bcard/, 'permanent card') : w;
}
const asCard = (s: ObjectSpec) => cardWords(s);
/** What a cost asks, as part of a sentence: "{2}", "3 life", "sacrifice a creature", "{X}, where X is this card's power". */
function costsSaid(costs: Cost[] | undefined, verb = false): string {
  const pay = verb ? 'pay ' : '';
  return (costs ?? []).map((c): string => {
    switch (c.kind) {
      case 'mana': return `${pay}${c.mana}`;
      case 'mana_amount': return plainAmount(c.amount) ? `${pay}{${String(c.amount)}}` : `${pay}{X}, where X is ${amountWords(c.amount)}`;
      case 'pay_life': return plainAmount(c.amount) ? `${pay}${String(c.amount)} life` : `${pay}life equal to ${amountWords(c.amount)}`;
      case 'sacrifice': return `sacrifice ${specWords({ ...c.what, controller: undefined })}`;
      case 'discard': return c.what && c.amount === 1 ? `discard ${cardWords({ ...c.what, zone: undefined })}` : `discard ${countOfThings(c.amount, 'card')[0]}`;
      case 'exile': return `exile ${specWords(c.what)}`;
      case 'return_to_hand': return `return ${specWords(c.what)} to its owner's hand`;
      case 'tap_other': return `tap ${specWords(c.what)}`;
      case 'one_of': return c.options.map((o) => costsSaid(o)).join(' or ');
      case 'put_counters': return `put ${typeof c.amount === 'number' && c.amount === 1 ? an(`${c.counter} counter`) : countOfThings(c.amount, `${c.counter} counter`)[0]} on ${specWords(c.on)}`;
      case 'mill': return `mill ${countOfThings(c.amount, 'card')[0]}`;
      case 'keyword': if (c.name === 'energy' && /^(?:\{E\})+$/.test(c.param ?? '')) return `pay ${c.param}`; if (c.name === 'energy') return `pay energy equal to ${amountWords((c as { amount?: Amount }).amount)}`; return c.name.replace(/_/g, ' ');
      default: return c.kind.replace(/_/g, ' ');
    }
  }).join(' and ');
}
/** How a card arrives: " tapped", " face down", " transformed". */
const stateWords = (e: { tapped?: boolean; faceDown?: boolean; faceDownAs?: string[]; transformed?: boolean }) => `${e.tapped ? ' tapped' : ''}${e.faceDown ? ` face down${e.faceDownAs ? ` as ${[...e.faceDownAs].reverse().join(' ')}s` : ''}` : ''}${e.transformed ? ' transformed' : ''}`;

/**
 * The words of each option of a choice: the card's own bullet lines when there is one per option
 * (700.2), else what each option does in plain words. Never bare effect names, and never the same words twice:
 * where one option differs only by "face down", the other says "face up".
 */
export function optionWords(oracleText: string | null | undefined, options: Effect[][], env: WordsEnv = {}): string[] {
  const lines = (oracleText ?? '').split('\n').filter((l) => /^\s*[•●]/.test(l)).map((l) => l.replace(/^\s*[•●]\s*/, ''));
  if (lines.length === options.length) return lines;
  const said = options.map((o, k) => effectsWords(o, env) || `Option ${k + 1}`);
  return said.map((w) => (said.some((o) => o !== w && o.replace(' face down', '') === w) ? `${w} face up` : w));
}
