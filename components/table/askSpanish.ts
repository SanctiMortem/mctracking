/**
 * What the rules engine describes as data (rules/stack/ask.ts), said in Spanish: objects ("la criatura objetivo que
 * controlas"), effects ("robar 2 cartas"), conditions and costs. The English of the same things is made by the engine
 * (rules/stack/words.ts). Everything here is all or nothing: a part it has no words for gives null, and the player
 * reads the whole question in English instead of half a sentence or, worse, one that leaves a condition out.
 * Card names, creature types, land types and keywords stay in English, as the cards show them.
 */
import type { Amount, Condition, Cost, Effect, ObjectSpec, StaticEffect, TokenSpec } from '@/rules/behaviour/types';
import { anyGraveyard, isAnyTarget } from '@/rules/stack/words';

/** Thrown inside, null outside. */
class NoWords extends Error {}
const no = (): never => { throw new NoWords(); };
const orNull = (f: () => string): string | null => { try { return tidy(f()); } catch (e) { if (e instanceof NoWords) return null; throw e; } };
const tidy = (s: string) => s.replace(/ {2,}/g, ' ').replace(/\bde el (?=\p{Ll})/gu, 'del ').replace(/\ba el (?=\p{Ll})/gu, 'al ').trim();

const NOUN: Record<string, [string, string, boolean]> = {
  permanent: ['permanente', 'permanentes', false], creature: ['criatura', 'criaturas', true], land: ['tierra', 'tierras', true],
  artifact: ['artefacto', 'artefactos', false], enchantment: ['encantamiento', 'encantamientos', false], planeswalker: ['planeswalker', 'planeswalkers', false],
  battle: ['batalla', 'batallas', true], instant: ['instantáneo', 'instantáneos', false], sorcery: ['conjuro', 'conjuros', false],
  card: ['carta', 'cartas', true], spell: ['hechizo', 'hechizos', false], token: ['ficha', 'fichas', true], ability: ['habilidad', 'habilidades', true],
  commander: ['comandante', 'comandantes', false],
};
const noun = (k: string) => NOUN[k] ?? no();
const list = (xs: string[], or = true) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} ${or ? (/^h?o/i.test(xs[xs.length - 1]) ? 'u' : 'o') : (/^h?i(?!e)/i.test(xs[xs.length - 1]) ? 'e' : 'y')} ${xs[xs.length - 1]}` : xs[0] ?? '');

/** An adjective for a feminine or plural noun: "blanco" → "blancas", "verde" → "verdes", "azul" → "azules". */
const agree = (w: string, fem: boolean, many: boolean) => { const g = fem && /o$/.test(w) ? w.replace(/o$/, 'a') : fem && /or$/.test(w) ? `${w}a` : w; return !many ? g : /[aeiou]$/.test(g) ? `${g}s` : `${g}es`; };
const COLOUR: Record<string, string> = { white: 'blanco', blue: 'azul', black: 'negro', red: 'rojo', green: 'verde', colorless: 'incoloro', multicolored: 'multicolor' };
const SUPER: Record<string, string> = { legendary: 'legendario', basic: 'básico', snow: 'nevado' };
const STATE: Record<string, string> = { tapped: 'girado', untapped: 'enderezado', attacking: 'atacante', blocking: 'bloqueador', equipped: 'equipado', enchanted: 'encantado' };
const STAT: Record<string, string> = { power: 'fuerza', toughness: 'resistencia', mana_value: 'valor de maná', power_and_toughness: 'fuerza y resistencia totales' };
const ZONE_YOURS: Record<string, string> = { hand: 'mano', graveyard: 'cementerio', library: 'biblioteca', exile: 'exilio' };
const PERMANENT_TYPES = ['artifact', 'battle', 'creature', 'enchantment', 'land', 'planeswalker'];
/** What the words below know how to say. Anything else a description asks for is not left out silently. */
const SAID = new Set(['quantifier', 'count', 'min', 'types', 'anyTypes', 'noun', 'notTypes', 'subtypes', 'notSubtypes', 'supertypes', 'notSupertypes', 'colors', 'controller', 'owner', 'zone', 'zones', 'stat', 'stats', 'is',
  'hasCounter', 'hasKeyword', 'lacksKeyword', 'ofChosen', 'named', 'anyOf', 'notThis', 'notHost', 'notThat', 'enteredThisTurn', 'drawnThisTurn', 'countAmount', 'notChosenThisWay']);

const compare = (op: string, v: string) => ({ '<': `menor que ${v}`, '<=': `${v} o menos`, '>': `mayor que ${v}`, '>=': `${v} o más`, '==': v, '!=': `distinto de ${v}` } as Record<string, string>)[op] ?? no();

/**
 * `actor`: who does what comes next ("robar"; anyone else "roba"). `reader`: who is being asked, the "tú" of the
 * sentence (the card's "you" unless another player is asked: then the card's "you" is `you`, by name).
 */
interface Env { /** The name of "it". */ it?: string; actor?: string; reader?: string; you?: string; /** "This" may not be on the battlefield: "esta carta". */ card?: boolean }
const EACH = ['each_opponent', 'each_player', 'each_other_player'];
/** ("Each opponent …" is asked one by one: "that player" is then the one reading.) */
const isThem = (who: unknown, them: string | undefined) => (who ?? 'you') === (them ?? 'you') || who === 'that_player' && EACH.includes(them ?? '');
const reads = (who: unknown, env: Env) => isThem(who, env.reader);
/** "que controla …", "de la mano de …": of someone who isn't the one reading. */
const WHOSE: Record<string, string> = { that_player: 'ese jugador', target_player: 'el jugador objetivo', opponent: 'un oponente', any_opponent: 'un oponente', defending_player: 'el jugador defensor' };
const whose = (who: NonNullable<ObjectSpec['controller']>, env: Env) => (typeof who !== 'string' ? no() : who === 'you' ? env.you ?? no() : who === 'opponent' && !reads('you', env) ? no() : WHOSE[who] ?? no());
/** Where it is or who has it: " de tu mano", " que controla un oponente". */
function place(s: ObjectSpec, zoned: string | null, env: Env): string {
  const holder = s.controller && s.controller !== 'any' ? s.controller : s.owner && s.owner !== 'any' ? s.owner : undefined;
  const yours = typeof holder === 'string' && reads(holder, env);
  if (zoned === 'library') return '';
  if (zoned === 'exile') return ` del exilio${!s.owner || s.owner === 'any' ? '' : reads(s.owner, env) ? ' de tu propiedad' : ` propiedad de ${whose(s.owner, env)}`}`;
  if (zoned) return !ZONE_YOURS[zoned] ? no() : yours ? ` de tu ${ZONE_YOURS[zoned]}` : !holder ? (zoned === 'hand' ? '' : ' de un cementerio') : `${zoned === 'hand' ? ' de la mano' : ' del cementerio'} de ${whose(holder, env)}`;
  if (s.controller && s.controller !== 'any') return yours ? ' que controlas' : ` que controla ${whose(s.controller, env)}`;
  return s.owner && s.owner !== 'any' ? (yours ? ' de tu propiedad' : no()) : '';
}

function spec(s: ObjectSpec | undefined, env: Env = {}, plain = false): string {
  if (!s) return env.it ?? no();
  for (const [k, v] of Object.entries(s)) if (v !== undefined && !SAID.has(k)) no();
  // "De tu mano y/o cementerio": the cards, then the zones of one player.
  if (s.zones?.length) {
    if (!reads(s.controller ?? s.owner ?? 'any', env) || s.zones.some((z) => !ZONE_YOURS[z])) no();
    return `${spec({ ...s, zones: undefined, controller: undefined, owner: undefined, zone: undefined, noun: 'card' }, env, plain)} de tu ${s.zones.map((z) => ZONE_YOURS[z]).join(' y/o ')}`;
  }
  // 115.4: "any target"; and the players a target may be besides the permanents.
  if (isAnyTarget(s)) {
    const n = typeof s.count === 'number' ? s.count : 1;
    switch (s.quantifier) {
      case 'target': return n === 1 ? 'cualquier objetivo' : `${n} objetivos`;
      case 'up_to_target': return n === 1 ? 'hasta un objetivo' : `hasta ${n} objetivos`;
      case 'another_target': return n === 1 ? 'otro objetivo' : `${n} otros objetivos`;
      case 'up_to_another_target': return n === 1 ? 'hasta otro objetivo' : `hasta ${n} otros objetivos`;
      default: return no();
    }
  }
  if (s.orPlayer) {
    const p = ({ any: 'un jugador', opponent: 'un oponente', you: 'tú' } as Record<string, string>)[s.orPlayer] ?? no();
    const said = spec({ ...s, orPlayer: undefined }, env, plain);
    return plain || (s.count ?? 1) !== 1 ? no() : `${said} o ${/target/.test(s.quantifier) && p !== 'tú' ? p.replace('un ', 'el ') + ' objetivo' : p}`;
  }
  const zoned = s.zone && s.zone !== 'battlefield' && s.zone !== 'stack' ? s.zone : null;
  if (s.quantifier === 'that' && env.it && s.noun !== 'permanent') return env.it;
  if (s.quantifier === 'this' || s.quantifier === 'that') {
    if (s.quantifier === 'this' && env.card) return 'esta carta';
    const [w, , fem] = noun(zoned || s.noun === 'card' ? 'card' : s.noun === 'spell' || s.noun === 'ability' ? s.noun : s.types?.length === 1 ? s.types[0] : 'permanent');
    return `${s.quantifier === 'this' ? (fem ? 'esta' : 'este') : fem ? 'esa' : 'ese'} ${w}`;
  }
  if (s.quantifier === 'one_of_those') return s.count === undefined || s.count === 1 ? (s.min === 0 ? 'hasta uno de ellos' : 'uno de ellos') : `${s.min === 0 ? 'hasta ' : ''}${s.count} de ellos`;
  if (s.quantifier === 'chosen_this_way') return 'los permanentes elegidos';
  if (s.quantifier === 'source_of_that' || s.quantifier === 'this_or_another') return no();
  const n = s.countAmount !== undefined ? 'X' : s.count ?? 1;
  const several = plain || n !== 1 || ['any_number', 'any_number_target', 'one_or_more'].includes(s.quantifier);
  if (s.anyOf?.length) {
    // "Una carta de criatura o una carta de Vehicle": each with its own article; only where no count or target goes around them.
    if (several || !['a', 'chosen', 'up_to'].includes(s.quantifier) || Object.keys(s).some((k) => !['quantifier', 'count', 'noun', 'anyOf', 'zone', 'controller', 'owner'].includes(k))) no();
    if (s.anyOf.some((x) => x.zone || x.controller || x.owner)) no();
    return `${s.quantifier === 'up_to' ? 'hasta ' : ''}${list(s.anyOf.map((x) => spec({ ...(s.noun ? { noun: s.noun } : {}), ...x, quantifier: 'a', count: undefined }, env)))}${place(s, zoned, env)}`;
  }

  // "Ability from an enchantment source": the types are its source's.
  if (s.noun === 'ability' && (s.types?.length || s.anyTypes?.length)) {
    return `${spec({ ...s, types: undefined, anyTypes: undefined }, env, plain)} de una fuente que sea ${list((s.types ?? s.anyTypes)!.map((t) => noun(t)[0]))}`;
  }
  const of = several ? 1 : 0;
  // The head noun and what comes with it: "carta de criatura", "criatura artefacto Golem", "ficha de criatura", "artefacto o encantamiento".
  const anyPermanent = !!s.anyTypes && PERMANENT_TYPES.every((t) => s.anyTypes!.includes(t)) && !s.anyTypes.includes('instant');
  const permanentCard = s.noun === 'card' && !!s.notTypes && ['instant', 'sorcery'].every((t) => s.notTypes!.includes(t));
  const notTypes = (s.notTypes ?? []).filter((t) => !permanentCard || (t !== 'instant' && t !== 'sorcery'));
  const isCard = s.noun === 'card' || !!zoned;
  const token = !!s.is?.includes('token') || s.noun === 'token';
  const types = s.is?.includes('commander') ? ['commander'] : [...(s.types ?? [])].sort((a, b) => (a === 'creature' ? -1 : b === 'creature' ? 1 : 0));
  const typed = types.length ? types.map((t) => noun(t)[0]).join(' ') : permanentCard || anyPermanent ? 'permanente' : s.anyTypes?.length ? list(s.anyTypes.map((t) => noun(t)[0])) : '';
  const subs = s.subtypes?.length ? list(s.subtypes) : '';
  const wrap = isCard ? 'card' : s.noun === 'spell' ? 'spell' : token ? 'token' : null;
  let head: string, fem: boolean, alternatives: string[] | null = null;
  if (wrap) {
    const [sg, pl, f] = noun(wrap);
    // "Carta de tierra básica": there the adjective of a type is about the type; "carta de criatura legendaria" too.
    const inner = [typed, subs].filter(Boolean).join(' ');
    const about = types.length ? noun(types[0])[2] : f;
    const adj = [...(s.supertypes ?? []).map((x) => agree(SUPER[x] ?? no(), inner && types.length ? about : f, several && !(inner && types.length))), ...(s.colors?.length ? [list(s.colors.map((c) => agree(COLOUR[c] ?? no(), inner && types.length ? about : f, several && !(inner && types.length))))] : [])];
    head = `${several ? pl : sg}${inner ? ` de ${inner}` : ''}${adj.length ? ` ${adj.join(' ')}` : ''}`; fem = f;
  } else {
    if (s.noun && !['permanent', 'ability', 'spell_or_ability'].includes(s.noun)) no();
    const base = types.length ? types[0] : s.noun === 'ability' ? 'ability' : 'permanent';
    fem = noun(base)[2];
    if (s.noun === 'spell_or_ability') {
      if (types.length || s.anyTypes?.length || subs || s.supertypes?.length || s.colors?.length) no();
      alternatives = ['spell', 'ability']; head = '';
    } else if (!types.length && s.anyTypes?.length && !anyPermanent) {
      if (subs || s.supertypes?.length || s.colors?.length) no();
      alternatives = s.anyTypes; head = '';
    } else head = [noun(base)[of], ...types.slice(1).map((t) => noun(t)[0]), subs, ...(s.supertypes ?? []).map((x) => agree(SUPER[x] ?? no(), fem, several)), s.colors?.length ? list(s.colors.map((c) => agree(COLOUR[c] ?? no(), fem, several))) : ''].filter(Boolean).join(' ');
  }

  const states = (s.is ?? []).filter((x) => x !== 'token' && x !== 'commander');
  const be = several ? 'sean' : 'sea';
  const nots = [...notTypes.map((t) => noun(t)[several && !wrap ? 1 : 0]), ...(s.notSubtypes ?? []), ...(s.notSupertypes ?? []).map((x) => agree(SUPER[x] ?? no(), fem, several)), ...(states.includes('nontoken') ? [several ? 'fichas' : 'ficha'] : [])];
  const adjs = states.filter((x) => x !== 'nontoken').map((x) => (x === 'face_down' ? 'boca abajo' : x === 'face_up' ? 'boca arriba' : STATE[x] ? agree(STATE[x], alternatives ? false : fem, several) : no()));
  const where = place(s, zoned, env);
  const withs = [...(s.stat ? [s.stat] : []), ...(s.stats ?? [])].map((x) => `${STAT[x.stat] ?? no()} ${compare(x.op, amount(x.value, env))}`)
    .concat(s.hasKeyword ? [s.hasKeyword] : [], s.hasCounter ? [s.hasCounter === 'any' ? 'un contador' : `un contador ${s.hasCounter}`] : []);
  const rest = `${nots.length ? ` que no ${be} ${nots.join(' ni ')}` : ''}${where}${withs.length ? ` con ${list(withs, false)}` : ''}${s.lacksKeyword ? ` sin ${s.lacksKeyword}` : ''}${s.notHost ? ' que no sea el permanente al que está anexado esto' : ''}${s.ofChosen ? ` ${s.ofChosen === 'color' ? 'del color elegido' : s.ofChosen === 'name' ? 'con el nombre elegido' : 'del tipo elegido'}` : ''}${s.named?.length ? ` con el nombre ${list(s.named)}` : ''}${s.enteredThisTurn ? ` que ${several ? 'entraron' : 'entró'} este turno` : ''}`;
  const drawn = `${s.drawnThisTurn ? ` ${several ? 'robadas' : 'robada'} este turno` : ''}${s.notChosenThisWay ? ` no ${agree('elegido', fem, several)} de esta manera` : ''}`;
  const target = /target/.test(s.quantifier);
  // Several kinds with an article each ("un artefacto o una criatura"); the rest of the description is about all of them.
  const core = (article: ((f: boolean) => string) | null) => {
    const after = `${adjs.length ? ` ${adjs.join(' ')}` : ''}${target ? ' objetivo' : ''}`;
    if (alternatives) return `${list(alternatives.map((t) => `${article ? `${article(noun(t)[2])} ` : ''}${noun(t)[of]}`))}${after}`;
    return `${article ? `${article(fem)} ` : ''}${head}${after}`;
  };
  const one = (f: boolean) => (f ? 'una' : 'un');
  const other = (f: boolean) => (f ? 'otra' : 'otro');
  if (s.countAmount !== undefined && !plain && /\bX\b/.test(amount(s.countAmount, env))) no();
  const each = s.countAmount !== undefined && !plain ? `, donde X es ${amount(s.countAmount, env)}` : '';
  const said = ((): string => {
    if (plain) return core(null);
    switch (s.quantifier) {
      case 'a': case 'chosen': return several ? `${n} ${core(null)}` : core(one);
      case 'another': return several ? `${n} ${agree('otro', fem, true)} ${core(null)}` : core(other);
      case 'each': return `cada ${s.notThis || s.notThat ? `${other(fem)} ` : ''}${core(null)}`;
      case 'another_each': return `cada ${other(fem)} ${core(null)}`;
      case 'target': return several ? `${s.min !== undefined && s.min < Number(n) ? `${s.min} ${Number(n) - s.min === 1 ? 'o' : 'a'} ` : ''}${n} ${core(null)}` : core((f) => (f ? 'la' : 'el'));
      case 'up_to_target': case 'up_to': return `hasta ${several ? `${n} ${core(null)}` : core(one)}`;
      case 'another_target': return several ? `${n} ${agree('otro', fem, true)} ${core(null)}` : core(other);
      case 'up_to_another_target': return several ? `hasta ${n} ${agree('otro', fem, true)} ${core(null)}` : `hasta ${core(other)}`;
      case 'any_number': case 'any_number_target': return `cualquier cantidad de ${core(null)}`;
      case 'one_or_more': return `${one(fem)} o más ${core(null)}`;
      case 'enchanted': case 'equipped': return `${fem ? 'la' : 'el'} ${head} ${agree(STATE[s.quantifier], fem, false)}`;
      default: return no();
    }
  })();
  return `${said}${drawn}${rest}${each}`;
}

function amount(a: Amount | undefined, env: Env = {}): string {
  if (typeof a === 'number' || a === 'X') return String(a);
  if (!a) return no();
  if ('countOf' in a && ['that', 'this', 'one_of_those'].includes(a.countOf.quantifier)) return no();
  if ('countOf' in a) return `la cantidad de ${spec(a.countOf, env, true)}`;
  if ('stat' in a && 'of' in a) return `${a.stat === 'mana_value' ? 'el' : 'la'} ${STAT[a.stat] ?? no()} de ${spec(a.of, env)}`;
  if ('counters' in a) return typeof a.on === 'string' ? no() : `la cantidad de contadores${a.counters === 'any' ? '' : ` ${a.counters}`} en ${spec(a.on, env)}`;
  if ('ref' in a) {
    if (a.ref === 'that_much') return 'esa cantidad';
    if (a.ref === 'cards_in_hand' && (!('of' in a) || !a.of || a.of === 'you')) return reads('you', env) ? 'la cantidad de cartas en tu mano' : no();
    if (a.ref === 'life_total' && (!('of' in a) || !a.of || a.of === 'you')) return reads('you', env) ? 'tu total de vidas' : no();
    return ({ die_result: 'el resultado del dado', number_chosen: 'el número elegido', highest_number_chosen: 'el número más alto elegido', life_lost_this_way: 'las vidas perdidas así', life_gained_this_way: 'las vidas ganadas así', cards_discarded_this_way: 'la cantidad de cartas descartadas así', sacrificed_this_way: 'la cantidad de permanentes sacrificados así', times_kicked: 'las veces que se pagó el kicker' } as Record<string, string>)[a.ref] ?? no();
  }
  if ('aggregate' in a && 'stat' in a && 'among' in a) return a.aggregate === 'greatest' ? `la mayor ${a.stat === 'mana_value' ? no() : STAT[a.stat] ?? no()} entre ${spec({ ...a.among, quantifier: 'a' }, env, true)}` : no();
  if ('multiply' in a) return a.by === 2 ? `el doble de ${amount(a.multiply, env)}` : a.by === 0.5 ? `la mitad de ${amount(a.multiply, env)}` : no();
  return no();
}

/** The letter for a computed number: X, or Y where the card's own X is part of it. */
const unknown = (is: string) => (/\bX\b/.test(is) ? 'Y' : 'X');

/** "una carta", "2 cartas", "esa cantidad de cartas", "X cartas" and what X is. */
function count(n: Amount | undefined, one: string, many: string, fem: boolean, env: Env = {}): [string, string] {
  if (n === 1) return [`${fem ? 'una' : 'un'} ${one}`, ''];
  if (typeof n === 'number' || n === 'X') return [`${n} ${many}`, ''];
  if (n && typeof n === 'object' && 'ref' in n && n.ref === 'that_much') return [`esa cantidad de ${many}`, ''];
  const x = amount(n, env), letter = unknown(x);
  return [`${letter} ${many}`, `, donde ${letter} es ${x}`];
}

const WHO: Record<string, string> = {
  each_opponent: 'cada oponente', chose_highest_number: 'cada jugador que eligió el número más alto', not_lowest_number: 'cada jugador que no eligió el número más bajo', each_player: 'cada jugador', each_other_player: 'cada otro jugador', each_other_opponent: 'cada otro oponente', any_opponent: 'un oponente', target_player: 'el jugador objetivo', target_opponent: 'el oponente objetivo',
  that_player: 'ese jugador', controller_of_target: 'el controlador del objetivo', owner_of_target: 'el propietario del objetivo', chosen_player: 'el jugador elegido', defending_player: 'el jugador defensor', its_controller: 'su controlador', its_owner: 'su propietario', attacking_player: 'el jugador atacante',
};
const mine = (who: unknown, env: Env) => isThem(who, env.actor);
const player = (who: unknown, env: Env) => (reads(who, env) ? no() : (who ?? 'you') === 'you' ? env.you ?? no() : WHO[String(who)] ?? no());
/** "robar" said to the player addressed, "cada oponente roba" of others. */
const act = (who: unknown, env: Env, inf: string, third: string) => (mine(who, env) ? inf : `${player(who, env)} ${third}`);
const your = (who: unknown, env: Env) => (reads(who, env) ? 'tu' : 'su');

const LASTS: Record<string, string> = { end_of_turn: ' este turno', this_combat: ' este combate', until_your_next_turn: ' hasta tu próximo turno', until_end_of_your_next_turn: ' hasta el final de tu próximo turno', until_your_next_end_step: ' hasta tu próximo paso final', while_source_on_battlefield: ' mientras este permanente siga en el campo de batalla', while_you_control_source: ' mientras controles este permanente', permanent: '', rest_of_game: '' };
const lasts = (d: string | undefined) => (d === undefined ? '' : LASTS[d] ?? no());
const arrives = (e: { tapped?: boolean; faceDown?: boolean; transformed?: boolean }, fem = true, many = false) => `${e.tapped ? ` ${agree('girado', fem, many)}` : ''}${e.faceDown ? ' boca abajo' : ''}${e.transformed ? ` ${agree('transformado', fem, many)}` : ''}`;
const under = (who: string | undefined) => (!who || who === 'you' ? '' : who === 'its_owner' || who === 'owner_of_target' ? ' bajo el control de su propietario' : no());
const DEST: Record<string, string> = { battlefield: 'en el campo de batalla', hand: 'en la mano de su propietario', graveyard: 'en el cementerio', exile: 'en el exilio', library_bottom: 'en el fondo de la biblioteca', library_top: 'en la parte superior de la biblioteca', command: 'en la zona de mando' };

function token(t: TokenSpec, n: Amount | undefined, env: Env): string {
  const many = n !== 1 && n !== undefined;
  if (t.sizeAmount !== undefined || t.abilities?.length || t.except || t.exceptions || t.attacking && !t.tapped) no();
  const state = `${t.tapped ? ` ${many ? 'giradas' : 'girada'}` : ''}${t.attacking ? ` y ${many ? 'atacantes' : 'atacante'}` : ''}`;
  if (t.copyOf) { const [c, w] = count(n ?? 1, 'ficha', 'fichas', true, env); return `${c} copia de ${spec(t.copyOf, env)}${state}${w}`; }
  const kinds = (t.types ?? []).filter((x) => x !== 'token' && x !== 'legendary');
  const subs = kinds.filter((x) => /^[A-Z]/.test(x)), cards = kinds.filter((x) => !/^[A-Z]/.test(x));
  const size = t.power !== undefined && t.toughness !== undefined ? ` ${t.power}/${t.toughness}` : '';
  const [c, w] = count(n ?? 1, 'ficha', 'fichas', true, env);
  const names = subs.length && size ? subs.join(' ') : t.name ?? no();
  const plainName = !size || !t.name || t.name === names || names.split(' ').every((x) => t.name!.split(' ').includes(x));
  const colours = (t.colors ?? []).map((x) => agree(COLOUR[x] ?? no(), true, false));
  const body = size ? ` de ${[...cards].sort((a) => (a === 'creature' ? -1 : 1)).map((x) => noun(x)[0]).join(' ')} ${names}${t.types?.includes('legendary') ? ' legendaria' : ''}${colours.length ? ` ${list(colours, false)}` : ''}${size}` : ` ${names}`;
  const counters = (t.counters ?? []).map((x) => { const [k, v] = count(x.amount, `contador ${x.counter}`, `contadores ${x.counter}`, false, env); return v ? no() : k; });
  const withs = [...(t.keywords ?? []), ...counters];
  return `${c}${body}${plainName ? '' : ` con el nombre ${t.name}`}${withs.length ? ` con ${list(withs, false)}` : ''}${state}${w}`;
}

/** "+2/+2", "-1/-1"; null-ish for anything but plain numbers and X. */
const size = (p: Amount, t: Amount) => [p, t].map((x) => (typeof x === 'number' ? `${x < 0 ? '-' : '+'}${Math.abs(x)}` : x === 'X' ? '+X' : no())).join('/');

function rule(r: StaticEffect, env: Env): string {
  if (r.kind === 'cant' && r.what && !r.who && !('detail' in r && r.detail) && !('by' in r && r.by) && !('whom' in r && r.whom)) {
    const what = r.what as ObjectSpec;
    const many = !['each', 'another_each', 'this', 'that'].includes(what.quantifier) && what.count !== undefined && what.count !== 1;
    const can = many ? 'no puedan' : 'no pueda';
    const does: Record<string, string> = { block: `${can} bloquear`, attack: `${can} atacar`, be_blocked: `${can} ser ${agree('bloqueado', true, many)}`, untap: many ? 'no se enderecen' : 'no se enderece' };
    return `hacer que ${spec(what, env)} ${does[r.action] ?? no()}`;
  }
  return no();
}

/** What each of the effects said below may have written on it. Anything more that a card asks for has no words here, so the effect has none. */
const FIELDS: Record<string, string> = {
  draw: 'who amount', mill: 'who amount', discard: 'who amount random', scry: 'who amount', surveil: 'who amount', gain_life: 'who amount', lose_life: 'who amount',
  join_attack: 'what whom', damage: 'to targets upTo amount source divided unpreventable', destroy: 'what noRegenerate random', exile: 'what until faceDown', sacrifice: 'who what', bounce: 'what to', tap: 'what', untap: 'what', transform: 'what', phase_out: 'what', regenerate: 'what',
  turn_face_up: 'what', turn_face_down: 'what', counter_spell: 'what', copy_spell: 'who what newTargets times exceptions', fight: 'a b', attach: 'what to player', gain_control: 'what duration', pump: 'what power toughness duration',
  grant: 'what keywords abilities remove removeAll duration', add_counters: 'what counter amount distribute newEvent', remove_counters: 'what counter amount', create_token: 'who amount token newEvent',
  move: 'what from to nthFromTop tapped underControlOf optional faceDown transformed attacking', return_from_graveyard: 'what to tapped underControlOf faceDown transformed', search_library: 'who what to tapped reveal optional upTo countAmount shuffle orTo',
  shuffle: 'who what zones', choose: 'who choice what', target: 'who anyNumber upTo', extra_land: 'who amount duration', add_mana: 'produces amount who choice', reveal_until: 'who until to tapped optional rest count attacking',
  keyword_action: 'name param amount who what rule newEvent', may: 'who effects ifDo ifNot oncePerTurn', if: 'condition then else', reflexive: 'effects each', delayed: 'event effects repeatsUntil', rule: 'rule duration next',
  choose_one: 'who options', trade_for_card: 'a b', piles: 'by what who chosen rest', choose_modes: 'min max modes repeat',
  reveal: 'who what', change_targets: 'what to', cast_free: 'who what mode optional alt exileAfter', becomes: 'what power toughness addTypes setTypes addSubtypes colors keywords duration',
};

function effect(e: Effect, env: Env): string {
  const known = FIELDS[e.kind]?.split(' ') ?? no();
  for (const [k, v] of Object.entries(e)) if (k !== 'kind' && v !== undefined && v !== false && !known.includes(k)) no();
  switch (e.kind) {
    case 'draw': { const [c, w] = count(e.amount, 'carta', 'cartas', true, env); return `${act(e.who, env, 'robar', 'roba')} ${c}${w}`; }
    case 'mill': { const [c, w] = count(e.amount, 'carta', 'cartas', true, env); return `${act(e.who, env, 'moler', 'muele')} ${c}${w}`; }
    case 'discard': {
      if (e.amount === 'hand') return `${act(e.who, env, 'descartar', 'descarta')} ${your(e.who, env)} mano`;
      const [c, w] = count(e.amount, 'carta', 'cartas', true, env);
      return `${act(e.who, env, 'descartar', 'descarta')} ${c}${e.random ? ' al azar' : ''}${w}`;
    }
    case 'scry': case 'surveil': return `${e.kind === 'scry' ? act(e.who, env, 'adivinar (scry)', 'adivina (scry)') : act(e.who, env, 'vigilar (surveil)', 'vigila (surveil)')} ${typeof e.amount === 'object' ? `X, donde X es ${amount(e.amount, env)}` : e.amount}`;
    case 'gain_life': case 'lose_life': { const [c, w] = count(e.amount, 'vida', 'vidas', true, env); return `${e.kind === 'gain_life' ? act(e.who, env, 'ganar', 'gana') : act(e.who, env, 'perder', 'pierde')} ${c}${w}`; }
    case 'damage': {
      if (e.source && e.source.quantifier !== 'this') no();
      const that = typeof e.amount === 'object' && 'ref' in e.amount && e.amount.ref === 'that_much';
      const sure = e.unpreventable ? ' (no se puede prevenir)' : '';
      const x = that ? 'esa cantidad' : amount(e.amount, env), letter = unknown(x);
      const [n, is] = that || typeof e.amount !== 'object' ? [x, ''] : [letter, `, donde ${letter} es ${x}`];
      if (e.divided || e.targets !== undefined) {
        if (!e.divided || e.to !== 'any_target' && typeof e.to === 'string') no();
        return `hacer ${n} de daño repartido como elijas entre ${typeof e.to === 'string' ? `${e.targets === undefined ? 'cualquier cantidad de' : e.divided && typeof e.targets === 'number' && e.targets > 1 && e.targets <= 5 ? ['uno', 'dos', 'tres', 'cuatro', 'cinco'].slice(0, e.targets).join(', ').replace(/, (\w+)$/, ' o $1') : `${e.upTo ? 'hasta ' : ''}${e.targets}`} objetivos` : spec(e.to as ObjectSpec, env)}${is}${sure}`;
      }
      if (typeof e.to === 'string' && reads(e.to, env)) return `hacerte ${n} de daño${is}${sure}`;
      const to = e.to === 'any_target' ? 'cualquier objetivo' : e.to === 'target_player_or_planeswalker' ? 'el jugador o planeswalker objetivo' : typeof e.to === 'string' ? player(e.to, env) : spec(e.to, env);
      return `hacer ${n} de daño a ${to}${is}${sure}`;
    }
    case 'destroy': return e.random ? no() : `destruir ${spec(e.what, env)}`;
    case 'exile': return `exiliar ${spec(e.what, { ...env, card: true })}${e.faceDown ? ' boca abajo' : ''}${e.until === 'source_leaves' ? ' hasta que este permanente deje el campo de batalla' : e.until === 'next_end_step' ? ' hasta el próximo paso final' : typeof e.until === 'object' ? ` hasta que ${spec(e.until.leaves, env)} deje el campo de batalla` : e.until ? no() : ''}`;
    case 'sacrifice': {
      const all = e.what.quantifier === 'each' || e.what.quantifier === 'another_each';
      const what = { ...e.what, controller: e.what.controller === 'you' && !mine(e.who, env) ? undefined : e.what.controller };
      if (all) no();
      return `${act(e.who, env, 'sacrificar', 'sacrifica')} ${spec(what, env)}`;
    }
    case 'bounce': return `${e.to === 'hand' ? 'regresar' : 'poner'} ${spec(e.what, env)} ${e.to === 'hand' ? 'a la mano de su propietario' : e.to === 'library_top' ? 'en la parte superior de la biblioteca de su propietario' : 'en el fondo de la biblioteca de su propietario'}`;
    case 'tap': case 'untap': return `${e.kind === 'tap' ? 'girar' : 'enderezar'} ${spec(e.what, env)}`;
    case 'transform': return `transformar ${spec(e.what, env)}`;
    case 'join_attack': return `hacer que ${spec(e.what, env)} pase a ser una criatura atacante que ataca ${e.whom === 'that_player' ? (env.reader === 'defending_player' ? 'a ti' : 'a ese jugador') : 'al jugador que elijas'}`;
    case 'phase_out': return `sacar de fase ${spec(e.what, env)}`;
    case 'regenerate': return `regenerar ${spec(e.what, env)}`;
    case 'turn_face_up': return `poner boca arriba ${spec(e.what, env)}`;
    case 'turn_face_down': return `poner boca abajo ${spec(e.what, env)}`;
    case 'counter_spell': return `contrarrestar ${e.what.quantifier === 'that' && !e.what.noun ? env.it ?? 'ese hechizo' : spec(e.what, env)}`;
    case 'copy_spell': return e.times !== undefined && e.times !== 1 || e.exceptions ? no() : `${act(e.who ?? env.actor, env, 'copiar', 'copia')} ${e.what.quantifier === 'this' ? 'este hechizo' : e.what.quantifier === 'that' && !e.what.noun ? env.it ?? 'ese hechizo' : e.what.quantifier === 'that' && e.what.noun === 'ability' ? (env.it ? `la habilidad disparada de ${env.it}` : 'esa habilidad') : spec(e.what, env)}${e.newTargets ? ' (con nuevos objetivos si quieres)' : ''}`;
    case 'trade_for_card': return `el controlador de ${spec(e.a, env)} lo sacrifica y regresa ${spec({ ...e.b, owner: undefined }, env)} al campo de batalla`;
    case 'fight': return `hacer que ${spec(e.a, env)} pelee con ${spec(e.b, env)}`;
    case 'attach': return e.player ? no() : `anexar ${spec(e.what, env)} ${spec(e.to, env) === spec(e.what, env) ? 'a lo elegido antes' : `a ${spec(e.to, env)}`}`;
    case 'gain_control': return `ganar el control de ${spec(e.what, env)}${lasts(e.duration)}`;
    case 'pump': return `dar ${size(e.power, e.toughness)} a ${spec(e.what, env)}${lasts(e.duration)}`;
    case 'grant': return e.removeAll || e.abilities?.length || e.remove?.length || !e.keywords.length ? no() : `${e.what.quantifier === 'that' && e.what.notThis ? 'si es otra criatura, ' : ''}dar ${list(e.keywords, false)} a ${spec(e.what, env)}${lasts(e.duration)}`;
    case 'add_counters': {
      if (typeof e.what === 'string' || e.distribute) return no();
      const [c, w] = count(e.amount, `contador ${e.counter}`, `contadores ${e.counter}`, false, env);
      return `poner ${c} en ${spec(e.what, env)}${w}`;
    }
    case 'remove_counters': {
      if (e.amount === 'all' || e.amount === 'any_number' || e.counter === 'any') return no();
      const [c, w] = count(e.amount, `contador ${e.counter}`, `contadores ${e.counter}`, false, env);
      return `quitar ${c} de ${spec(e.what, env)}${w}`;
    }
    case 'create_token': return e.newEvent ? no() : `${act(e.who, env, 'crear', 'crea')} ${token(e.token, e.amount, env)}`;
    case 'move': {
      const from = e.what.zone ?? e.from;
      if (e.attacking || e.faceDownAs) no();
      if (!reads('you', env)) no();
      const what = spec(from ? { ...e.what, zone: from } : e.what, { ...env, card: true });
      const many = typeof e.what.count === 'number' && e.what.count > 1;
      const yours = e.what.quantifier === 'that' || e.what.controller === 'you' || e.what.owner === 'you' || from === 'library';
      const nth = e.nthFromTop && e.nthFromTop > 1 ? `en la biblioteca de su propietario como la ${['segunda', 'tercera', 'cuarta', 'quinta'][e.nthFromTop - 2] ?? no()} carta desde arriba` : '';
      return `${e.optional ? 'puedes ' : ''}poner ${what} ${nth ? nth : e.to === 'hand' && yours ? 'en tu mano' : DEST[e.to] ?? no()}${arrives(e, true, many)}${under(e.underControlOf)}`;
    }
    case 'return_from_graveyard': {
      if (!reads('you', env)) no();
      const what = { ...e.what, zone: e.what.zone ?? ('graveyard' as const) };
      return `regresar ${spec(what, env)}${e.what.quantifier === 'this' ? ' de tu cementerio' : ''} ${e.to === 'battlefield' ? 'al campo de batalla' : e.to === 'hand' ? (anyGraveyard(e.what) ? 'a la mano de su propietario' : 'a tu mano') : no()}${arrives(e)}${under(e.underControlOf)}`;
    }
    case 'search_library': {
      if (e.countAmount !== undefined) no();
      const { count: n = 1 } = e.what;
      const many = n !== 1;
      const what = spec({ ...e.what, quantifier: e.what.quantifier === 'any_number' ? 'any_number' : e.upTo && many ? 'up_to' : 'a', controller: undefined, owner: undefined, zone: undefined, noun: 'card' }, env);
      const them = many ? 'ponerlas' : 'ponerla';
      const landUp = !!e.orTo && !many && e.to === 'hand' && e.orTo.to === 'battlefield' && e.orTo.what.types?.join() === 'land';
      if (e.orTo && !landUp) no();
      const to = landUp ? `ponerla en el campo de batalla${e.orTo!.tapped ? ' girada' : ''} si es una carta de tierra, o en tu mano si no lo es` : e.to === 'battlefield' ? `${them} en el campo de batalla${arrives(e, true, many)}` : e.to === 'hand' ? '' : e.to === 'graveyard' ? `${them} en ${your(e.who, env)} cementerio` : e.to === 'library_top' ? `${them} arriba` : no();
      if (!mine(e.who, env) || !reads(e.who, env)) no();
      const shows = e.reveal ? (many ? 'mostrarlas' : 'mostrarla') : '', goes = to || (shows && e.to === 'hand' ? `${them} en tu mano` : '');
      return `${e.optional ? 'puedes ' : ''}buscar en tu biblioteca ${what}${shows ? (goes ? `, ${shows}` : ` y ${shows}`) : ''}${goes ? ` y ${goes}` : ''}`;
    }
    case 'shuffle': return e.what || e.zones?.length ? no() : `${act(e.who, env, 'barajar', 'baraja')} ${your(e.who, env)} biblioteca`;
    case 'choose': return e.what ? `${act(e.who, env, 'elegir', 'elige')} ${spec(e.what, env)}` : no();
    case 'target': return e.anyNumber || e.upTo ? no() : `elegir ${WHO[e.who] ?? no()}`;
    case 'extra_land': return mine(e.who, env) ? `jugar ${e.amount === 1 ? 'una tierra adicional' : `${e.amount} tierras adicionales`}${lasts(e.duration)}` : no();
    case 'add_mana': return e.choice || typeof (e.amount ?? 1) !== 'number' || !e.produces?.length || Number(e.amount ?? 1) * e.produces.length > 10 ? no() : `${act(e.who, env, 'agregar', 'agrega')} ${e.produces.join('').repeat(Number(e.amount ?? 1))}`;
    case 'reveal_until': {
      if (e.count !== undefined && e.count !== 1 || e.attacking || !mine(e.who, env) || !reads(e.who, env)) no();
      const to = e.to === 'battlefield' ? `en el campo de batalla${arrives(e)}` : e.to === 'hand' ? 'en tu mano' : e.to === 'library_top' ? 'arriba' : e.to === 'graveyard' ? 'en tu cementerio' : e.to === 'exile' ? 'en el exilio' : no();
      return `mostrar cartas de la parte superior de tu biblioteca hasta que salga ${spec({ ...e.until, quantifier: 'a', noun: 'card', zone: undefined, controller: undefined }, env)}, luego ${e.optional ? 'puedes ponerla' : 'ponerla'} ${to}`;
    }
    case 'keyword_action': {
      if (e.param && (e.amount !== undefined || !/^\d+$/.test(e.param)) || !mine(e.who, env)) no();
      const n = e.param ? ` ${e.param}` : e.amount === undefined ? '' : typeof e.amount === 'object' ? no() : ` ${e.amount}`;
      const name = e.name.replace(/_/g, ' ');
      if (name === 'the ring tempts you') return 'hacer que el Anillo te tiente (the Ring tempts you)';
      if (/\b(the|you|your)\b/.test(name)) no();
      return e.what ? `aplicar ${name}${n} a ${spec(e.what, env)}` : `hacer ${name}${n}`;
    }
    case 'may': {
      // ("Target opponent may have you draw a card" needs words of its own; so does a choice about what others do.)
      if (e.oncePerTurn || e.effects.some((x) => x.kind === 'pay' || 'who' in x && x.who !== undefined && x.who !== (e.who ?? 'you'))) no();
      const inner = { ...env, actor: e.who ?? 'you' };
      const you = reads(e.who, env);
      return `${you ? 'puedes' : `${player(e.who, env)} puede`} ${effects(e.effects, inner).replace(/^puedes /, '')}${e.ifDo?.length ? `; si ${you ? 'lo haces' : 'lo hace'}: ${effects(e.ifDo, env)}` : ''}${e.ifNot?.length ? `; si no: ${effects(e.ifNot, env)}` : ''}`;
    }
    case 'if': {
      const c = e.condition as Condition;
      const k = typeof c === 'object' ? c.kind : '';
      return `${k === 'did' ? 'si lo haces' : k === 'did_not' ? 'si no lo haces' : `si ${condition(c, env)}`}: ${effects(e.then, env)}${e.else?.length ? `; si no: ${effects(e.else, env)}` : ''}`;
    }
    case 'reflexive': return `cuando lo hagas: ${effects(e.effects, { ...env, it: undefined })}`;
    case 'delayed': {
      const ev = e.event as unknown as Record<string, unknown>;
      if (e.repeatsUntil || ev.on !== 'step') no();
      const when = ev.step === 'end_combat' ? 'al final del combate' : ev.step === 'end' ? (ev.whose === 'your_next' ? 'al comienzo de tu próximo paso final' : ev.whose && ev.whose !== 'next' ? no() : 'al comienzo del próximo paso final') : ev.step === 'upkeep' && ev.whose === 'your_next' ? 'al comienzo de tu próximo mantenimiento' : no();
      return `${when}, ${effects(e.effects, { ...env, it: undefined })}`;
    }
    case 'rule': return e.next ? no() : `${rule(e.rule, env)}${lasts(e.duration)}`;
    case 'reveal': return typeof e.what === 'string' ? no() : `${act(e.who, env, 'mostrar', 'muestra')} ${e.what.quantifier === 'that' ? env.it ?? 'esa carta' : spec(e.what, env)}`;
    case 'change_targets': return e.to ? no() : e.what.singleTarget ? `cambiar el objetivo de ${spec({ ...e.what, singleTarget: undefined }, env)} con un solo objetivo` : `elegir nuevos objetivos para ${spec(e.what, env)}`;
    case 'cast_free': return e.alt || !mine(e.who, env) ? no() : `${e.optional ? 'puedes ' : ''}${e.mode === 'play' ? 'jugar' : 'lanzar'} ${e.what.quantifier === 'that' ? env.it ?? 'esa carta' : spec(e.what, env)} sin pagar su coste de maná${e.exileAfter ? ' (se exilia en vez de ir a un cementerio)' : ''}`;
    case 'becomes': {
      const all = [...(e.setTypes ?? e.addTypes ?? []), ...(e.addSubtypes ?? [])];
      if (e.setTypes && e.addTypes || !all.length && e.power === undefined || (e.power === undefined) !== (e.toughness === undefined)) no();
      const cards = all.filter((x) => !/^[A-Z]/.test(x)).sort((a, b) => (a === 'creature' ? -1 : b === 'creature' ? 1 : 0)), subs = all.filter((x) => /^[A-Z]/.test(x));
      const as = [...(cards.length ? cards.map((x) => noun(x)[0]) : ['permanente']), ...subs, ...(e.colors?.length ? [list(e.colors.map((x) => agree(COLOUR[x] ?? no(), cards.length ? noun(cards[0])[2] : false, false)), false)] : []),
        ...(e.power !== undefined ? [[e.power, e.toughness].map((x) => (typeof x === 'object' ? no() : x)).join('/')] : [])].join(' ');
      const w = e.what, many = !['each', 'another_each', 'this', 'that'].includes(w.quantifier) && w.count !== undefined && w.count !== 1;
      return `hacer que ${spec(w, env)} se ${many ? 'conviertan' : 'convierta'} en ${as}${e.keywords?.length ? ` con ${list(e.keywords, false)}` : ''}${e.setTypes || !all.length ? '' : ' además de sus otros tipos'}${e.name ? ` llamado ${e.name}` : ''}${e.loseAbilities ? `, ${many ? 'pierdan' : 'pierda'} ${e.abilities?.length ? 'las demás' : 'todas sus'} habilidades` : ''}${e.abilities?.length ? ` y ${many ? 'ganen' : 'gane'} ${e.abilities.length > 1 ? `${e.abilities.length} habilidades nuevas` : 'una habilidad nueva'}` : ''}${lasts(e.duration)}`;
    }
    case 'piles': return `${act(e.by, env, 'separar', 'separa')} ${spec(e.what, env)} en dos montones; ${act(e.who, env, 'elegir', 'elige')} uno: ${effects(e.chosen, { ...env, actor: e.who })}${e.rest?.length ? `; con el otro: ${effects(e.rest, { ...env, actor: e.who })}` : ''}`;
    case 'choose_one': return `${act(e.who, env, 'elegir', 'elige')} una opción: ${e.options.map((o) => effects(o, env)).join(' / ')}`;
    case 'choose_modes': return `elegir ${e.min === e.max ? e.max : `de ${e.min} a ${e.max}`}${e.repeat ? ' (se puede repetir)' : ''}: ${e.modes.map((m) => effects(m, env)).join(' / ')}`;
    default: return no();
  }
}

function effects(list_: Effect[], env: Env, itFor = Infinity): string {
  let out = '';
  list_.forEach((e, k) => {
    const w = effect(e, k < itFor ? env : { ...env, it: undefined });
    out += !out ? w : /^(si|cuando) /.test(w) ? `; ${w}` : `, luego ${w}`;
  });
  return out || no();
}

const IS_SO: Record<string, string> = {
  kicked: 'se pagó su kicker', was_cast: 'se lanzó', cast_from_hand: 'se lanzó desde una mano', cast_from_graveyard: 'se lanzó desde un cementerio', cast_from_exile: 'se lanzó desde el exilio', city_blessing: 'tienes la bendición de la ciudad (city’s blessing)',
};
function condition(c: Condition, env: Env = {}): string {
  if (typeof c !== 'object' || !reads('you', env)) return no();
  switch (c.kind) {
    case 'controls': {
      if (c.who !== 'you') return no();
      const what = { ...c.what, controller: undefined };
      const other = c.what.quantifier === 'another' || c.what.notThat || c.what.notThis;
      if (c.atLeast === 1) return `controlas ${spec({ ...what, quantifier: other ? 'another' : 'a', notThat: undefined, notThis: undefined }, env)}`;
      if (other) return no();
      const n = c.atLeast !== undefined ? `${c.atLeast} o más` : c.fewerThan !== undefined ? `menos de ${c.fewerThan}` : c.exactly !== undefined ? `exactamente ${c.exactly}` : no();
      return `controlas ${n} ${spec({ ...what, quantifier: 'a' }, env, true)}`;
    }
    case 'that_is': return `es ${spec({ ...(c as { what: ObjectSpec }).what, quantifier: 'a' }, env)}`;
    case 'turn': { const w = (c as { whose?: string }).whose; return w === 'your' ? 'es tu turno' : w === 'opponent' ? 'es el turno de un oponente' : 'no es tu turno'; }
    case 'compare': {
      const x = c as unknown as { left: Amount; op: string; right: Amount };
      const is = ({ '<': 'es menor que', '<=': 'es como máximo', '==': 'es', '>=': 'es al menos', '>': 'es mayor que', '!=': 'no es' } as Record<string, string>)[x.op] ?? no();
      return `${amount(x.left, env)} ${is} ${amount(x.right, env)}`;
    }
    case 'this_turn': {
      const ev = c.event as { on?: string; what?: ObjectSpec } | undefined;
      return ev?.on === 'attacks' && ev.what?.controller === 'you' && Object.keys(ev).length === 2 ? `atacaste con ${spec({ ...ev.what, quantifier: 'a', controller: undefined }, env)} este turno` : no();
    }
    case 'mana_spent_from': return `se gastó maná de ${spec({ ...c.what, quantifier: 'a' }, env)} para lanzarlo`;
    default: return IS_SO[c.kind] ?? no();
  }
}

function cost(c: Cost): string {
  const it = (s: ObjectSpec) => s.quantifier === 'this' || s.quantifier === 'that';
  // (Said as the player's own: "que controlas" adds nothing to what they pay with.)
  const own = (s: ObjectSpec): string => spec({ ...s, controller: s.zone && s.zone !== 'battlefield' ? 'you' : undefined, quantifier: s.quantifier === 'each' ? no() : 'a' });
  switch (c.kind) {
    case 'mana': return `pagar ${c.mana}`;
    case 'mana_amount': return typeof c.amount === 'number' ? `pagar {${c.amount}}` : no();
    case 'pay_life': return typeof c.amount === 'number' ? `pagar ${c.amount} ${c.amount === 1 ? 'vida' : 'vidas'}` : no();
    case 'discard': return c.what && !it(c.what) ? (c.amount === 1 ? `descartar ${spec({ ...c.what, noun: 'card', zone: undefined, controller: undefined, quantifier: 'a' })}` : no()) : c.what ? no() : `descartar ${count(c.amount, 'carta', 'cartas', true)[0]}`;
    case 'sacrifice': return it(c.what) ? 'sacrificarlo' : `sacrificar ${own(c.what)}`;
    case 'exile': return c.amount !== undefined || it(c.what) ? no() : `exiliar ${own(c.what)}`;
    case 'return_to_hand': return it(c.what) ? 'regresarlo a la mano de su propietario' : `regresar ${own(c.what)} a la mano de su propietario`;
    case 'behold': return `contemplar ${spec(c.what, {})}${c.exile ? ' y exiliarlo' : ''}`;
    case 'tap_other': return `girar ${own({ ...c.what, is: ['untapped'] })}`;
    case 'untap_other': return `enderezar ${own(c.what)}`;
    case 'put_counters': return typeof c.amount === 'number' && it(c.on) ? `ponerle ${count(c.amount, `contador ${c.counter}`, `contadores ${c.counter}`, false)[0]}` : no();
    case 'mill': return typeof c.amount === 'number' ? `moler ${count(c.amount, 'carta', 'cartas', true)[0]}` : no();
    case 'one_of': return list(c.options.map((o) => (o.length ? list(o.map(cost), false) : no())));
    default: return no();
  }
}

/** `bare`: only the kind ("tierra", "tierras"), where the sentence has its own article. */
export const specEs = (s: ObjectSpec, many?: boolean, bare?: boolean): string | null => orNull(() => (bare && !many ? spec(s).replace(/^una? /, '') : spec(s, {}, many)));
export const effectsEs = (e: { effects: Effect[]; actor?: string; you?: string; it?: string; itFor?: number }): string | null => orNull(() => effects(e.effects, { it: e.it === '@each' ? 'cada uno de ellos' : e.it, actor: e.actor, reader: e.actor, you: e.you }, e.itFor));
export const conditionEs = (c: Condition): string | null => orNull(() => condition(c));
/** "pagar {2} y descartar una carta". */
export const costsEs = (cs: Cost[]): string | null => orNull(() => (cs.length ? list(cs.map((c, k) => { const w = cost(c); return k && /^pagar /.test(w) && /^pagar /.test(cost(cs[0])) ? w.slice(6) : w; }), false) : no()));
