/**
 * Plain words for the notes players read: what an object description, an amount or a condition
 * says ("you control three or more Bears", "the number of creatures you control"), never JSON.
 */
import type { Amount, Condition, ObjectSpec } from '../behaviour/types';

const plural = (w: string) => (/s$/.test(w) ? w : `${w}s`);

/** "a green creature you control", "each nonland permanent an opponent controls", "it". */
export function specWords(s: ObjectSpec | undefined, many = false): string {
  if (!s) return 'it';
  if (s.quantifier === 'this') return 'this';
  if (s.quantifier === 'that') return 'it';
  const bits: string[] = [];
  if (s.is?.length) bits.push(...s.is.filter((x) => x !== 'commander'));
  if (s.colors?.length) bits.push(s.colors.join(' or '));
  if (s.supertypes?.length) bits.push(...s.supertypes);
  if (s.notTypes?.length) bits.push(...s.notTypes.map((t) => `non${t}`));
  const noun = s.is?.includes('commander') ? 'commander' : s.types?.length ? s.types.join(' ') : s.anyTypes?.length ? s.anyTypes.join(' or ') : s.noun ?? (s.subtypes?.length ? '' : 'permanent');
  // "Bears": a subtype on its own is the noun.
  if (s.subtypes?.length) bits.push(noun || !many ? s.subtypes.join(' or ') : s.subtypes.map(plural).join(' or '));
  // ("Creature cards from a graveyard": with a zone the plural is on "cards".)
  const zoned = (s.zone === 'hand' && s.controller === 'you') || s.zone === 'graveyard' || s.zone === 'library' || s.zone === 'exile';
  if (noun) bits.push(many && !zoned ? plural(noun) : noun);
  const who = s.controller === 'you' ? ' you control' : s.controller === 'opponent' ? ' an opponent controls' : '';
  const stats = [...(s.stat ? [s.stat] : []), ...(s.stats ?? [])];
  const stat = stats.length ? ` with ${stats.map((st) => `${st.stat === 'power_and_toughness' ? 'total power and toughness' : st.stat.replace('_', ' ')} ${compareWords(st.op, amountWords(st.value))}`).join(' and ')}` : '';
  const body = `${bits.join(' ')}`.trim();
  const q = many ? '' : s.quantifier === 'each' || s.quantifier === 'another_each' ? 'each ' : s.quantifier === 'another' ? 'another ' : /target/.test(s.quantifier) ? 'target ' : /^[aeiou]/i.test(body) ? 'an ' : 'a ';
  const card = many ? 'cards' : 'card';
  const yours = s.controller === 'you' || s.owner === 'you';
  const where = s.zone === 'hand' && s.controller === 'you' ? ` ${card} from your hand` : s.zone === 'graveyard' ? ` ${card} from ${yours ? 'your' : 'a'} graveyard` : s.zone === 'library' || s.zone === 'exile' ? ` ${card}` : '';
  return `${q}${body}${where}${where ? '' : who}${stat}`.replace(/\s+/g, ' ').replace(/\bcard card\b/, 'card').replace(/\bcard cards\b/, 'cards').trim();
}

/** "less than 5", "3 or less", "4 or greater": a limit as the card words it. */
export function compareWords(op: string, v: string): string {
  switch (op) {
    case '<': return `less than ${v}`;
    case '<=': return `${v} or less`;
    case '>': return `greater than ${v}`;
    case '>=': return `${v} or greater`;
    case '==': return v;
    case '!=': return `other than ${v}`;
    default: return `${op} ${v}`;
  }
}

/** "3", "X", "the number of creatures you control", "its power", "that much". */
export function amountWords(a: Amount | undefined): string {
  if (a === undefined) return 'some';
  if (typeof a === 'number' || a === 'X') return String(a);
  if ('countOf' in a) return `the number of ${specWords(a.countOf, true)}`;
  if ('stat' in a && 'of' in a) return `${a.of.quantifier === 'this' ? "this's" : 'its'} ${a.stat.replace('_', ' ')}`;
  if ('aggregate' in a) return `the ${a.aggregate} ${a.stat.replace('_', ' ')} among ${specWords(a.among, true)}`;
  if ('counters' in a) return typeof a.on === 'string' ? `the number of ${a.counters} counters ${a.on === 'you' ? 'you have' : `${a.on.replace(/_/g, ' ')} has`}` : `the number of ${a.counters} counters on ${specWords(a.on)}`;
  // "the mana spent to cast it" names what it is about ("mana spent to cast is 0" said nothing of whom).
  if ('ref' in a && a.ref === 'mana_spent_to_cast') return `the mana spent to cast ${typeof a.of === 'object' && a.of.quantifier === 'that' ? 'it' : 'this'}`;
  if ('ref' in a) return a.ref.replace(/_/g, ' ');
  if ('multiply' in a) return `${amountWords(a.multiply)} × ${a.by}`;
  if ('sum' in a) return a.sum.map(amountWords).join(' + ');
  if ('text' in a) return a.text;
  if ('countPlayers' in a) return `the number of ${a.countPlayers}`;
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

const OPS: Record<string, string> = { '<': 'is less than', '<=': 'is at most', '==': 'is', '>=': 'is at least', '>': 'is more than', '!=': "isn't" };

/** "you control three or more Bears", "no mana was spent to cast it", "a permanent you controlled left this turn". */
export function conditionWords(c: Condition): string {
  if (typeof c === 'string') return c;
  const k = c as { kind: string } & Record<string, unknown>;
  switch (k.kind) {
    case 'controls': {
      const x = c as Extract<Condition, { kind: 'controls' }>;
      // "You control a legendary creature" (not "1 or more legendary creatures").
      if (x.atLeast === 1) return `${x.who === 'you' ? 'you control' : `${String(x.who).replace(/_/g, ' ')} controls`} ${specWords({ ...x.what, quantifier: 'a', controller: undefined })}`;
      const n =x.atLeast !== undefined ? `${x.atLeast} or more ` : x.fewerThan !== undefined ? `fewer than ${x.fewerThan} ` : x.exactly !== undefined ? `exactly ${x.exactly} ` : '';
      return `${x.who === 'you' ? 'you control' : `${String(x.who).replace(/_/g, ' ')} controls`} ${n}${specWords({ ...x.what, quantifier: 'a', controller: undefined }, !!n)}`.replace(/ a /, ' ');
    }
    case 'compare': {
      // "An opponent controls more lands than you": one single opponent's count against yours.
      const l = k.left as { countOf?: ObjectSpec }, r = k.right as { countOf?: ObjectSpec };
      if (k.op === '>' && l?.countOf?.controller === 'any_opponent' && r?.countOf?.controller === 'you') return `an opponent controls more ${specWords({ ...l.countOf, quantifier: 'each', controller: undefined }, true)} than you`;
      return `${amountWords(k.left as Amount)} ${OPS[String(k.op)] ?? k.op} ${amountWords(k.right as Amount)}`;
    }
    case 'text': return String(k.text ?? 'what the card says');
    case 'not': return `not ${conditionWords(k.of as Condition)}`;
    case 'and': return (k.of as Condition[]).map(conditionWords).join(' and ');
    case 'or': return (k.of as Condition[]).map(conditionWords).join(' or ');
    case 'that_is': return `it is ${specWords({ ...(k.what as ObjectSpec), quantifier: 'a' })}`;
    case 'turn': return k.whose === 'your' ? "it's your turn" : k.whose === 'opponent' ? "it's an opponent's turn" : "it isn't your turn";
    case 'this_turn': return `${pastEventWords(k.event as Record<string, unknown> | undefined)} this turn`;
    default: return k.kind.replace(/_/g, ' ');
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
  const what = (fallback: string) => (ev.what && typeof ev.what === 'object' ? specWords({ ...(ev.what as ObjectSpec), quantifier: 'a' }) : fallback);
  const NUM = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  switch (on) {
    case 'attack_declared': {
      const min = typeof ev.min === 'number' ? ev.min : 1;
      return min > 1 ? `${who} attacked with ${NUM[min] ?? min} or more creatures` : `${who} attacked`;
    }
    case 'attacks': return `${what('a creature')} attacked`;
    case 'cast': return `${who} cast ${what('a spell')}`;
    case 'enters': return `${what('a permanent')} entered the battlefield`;
    case 'dies': return `${what('a creature')} died`;
    case 'leaves': return `${what('a permanent')} left the battlefield`;
    case 'put_into_graveyard': return `${what('a card')} was put into a graveyard${ev.from ? ` from ${String(ev.from).replace(/_/g, ' ')}` : ''}`;
    case 'sacrifices': return `${who} sacrificed ${what('a permanent')}`;
    case 'gains_life': return `${who} gained life`;
    case 'loses_life': return `${who} lost life`;
    case 'token_created': return `${who} created a token`;
    case 'draws': return `${who} drew a card`;
    case 'keyword_action': {
      const n = String(ev.name ?? '').replace(/_/g, ' ');
      return `${who} ${!n ? 'did that' : /bend$/.test(n) ? n.replace(/bend$/, 'bent') : /e$/.test(n) ? `${n}d` : `${n}ed`}`;
    }
    case 'step': return `${String(ev.whose ?? '') === 'your' ? 'your' : 'the'} ${ev.step === 'end_combat' ? 'end of combat' : String(ev.step ?? 'step').replace(/_/g, ' ')} step began`;
    default: return `${on.replace(/_/g, ' ') || 'it'} happened`;
  }
}

const an = (w: string) => (/^[aeiou]/i.test(w) ? `an ${w}` : `a ${w}`);
const whoWords = (w: unknown) => (w === 'you' || w === undefined ? '' : `${String(w).replace(/_/g, ' ')}: `);

/** "a 1/1 white Soldier creature token with flying", "a Treasure token", "a token that's a copy of it". */
function tokenWords(t: { name?: string; power?: string; toughness?: string; colors?: string[]; types?: string[]; keywords?: string[]; copyOf?: ObjectSpec; tapped?: boolean; attacking?: boolean } | undefined, n: Amount | undefined): string {
  if (!t) return 'a token';
  const many = n !== 1;
  const count = many ? `${amountWords(n)} ` : '';
  const state = `${t.tapped ? ' tapped' : ''}${t.tapped && t.attacking ? ' and' : ''}${t.attacking ? ' attacking' : ''}`;
  if (t.copyOf) return `${many ? count : 'a '}token${many ? 's' : ''} that${many ? ' are copies' : "'s a copy"} of ${specWords(t.copyOf)}${state}`;
  const size = t.power !== undefined && t.toughness !== undefined ? `${t.power}/${t.toughness} ` : '';
  const types = (t.types ?? []).filter((x) => x !== t.name && x !== 'token').join(' ');
  const body = `${size}${(t.colors ?? []).join(' and ')} ${t.name ?? ''} ${size ? types : ''} token${many ? 's' : ''}`.replace(/\s+/g, ' ').trim();
  return `${many ? count : `${an(body).split(' ')[0]} `}${body}${t.keywords?.length ? ` with ${t.keywords.join(', ')}` : ''}${state}`;
}

/** "2 untapped creatures you control", "up to 3 lands": an untargeted pick of several says how many. */
function countedWords(s: ObjectSpec): string {
  if (typeof s.count !== 'number' || s.count < 2 || !['a', 'another', 'chosen', 'up_to'].includes(s.quantifier)) return specWords(s);
  return `${s.quantifier === 'up_to' ? 'up to ' : ''}${s.count} ${s.quantifier === 'another' ? 'other ' : ''}${specWords(s, true)}`;
}

/** What an effect does, in a few words, for "do it?" questions and the options of a choice ("put a creature card onto the battlefield"). */
export function effectWords(e: import('../behaviour/types').Effect): string {
  const x = e as { kind: string } & Record<string, unknown>;
  const what = x.what && typeof x.what === 'object' ? specWords(x.what as ObjectSpec) : '';
  const n = x.amount as Amount | undefined;
  const s = n === 1 ? '' : 's';
  const who = whoWords(x.who);
  const all = (list: unknown) => ((list as import('../behaviour/types').Effect[] | undefined) ?? []).map(effectWords).join(', then ');
  switch (x.kind) {
    case 'move': return `put ${what} ${x.to === 'battlefield' ? 'onto the battlefield' : x.to === 'hand' ? 'into your hand' : x.to === 'library_bottom' ? "on the bottom of its owner's library" : x.to === 'library_top' ? "on top of its owner's library" : `into the ${String(x.to).replace(/_/g, ' ')}`}${x.tapped ? ' tapped' : ''}${x.attacking ? ' and attacking' : ''}`;
    case 'draw': return `${who}draw ${amountWords(n)} card${s}`;
    case 'mill': return `${who}mill ${amountWords(n)} card${s}`;
    case 'discard': return `${who}discard ${n === ('hand' as unknown) ? 'your hand' : `${amountWords(n)} card${s}`}`;
    case 'scry': case 'surveil': return `${who}${x.kind} ${amountWords(n)}`;
    case 'gain_life': return `${who}gain ${amountWords(n)} life`;
    case 'lose_life': return `${who}lose ${amountWords(n)} life`;
    case 'set_life': return `${who}life total becomes ${amountWords(n)}`;
    case 'sacrifice': return `${who}sacrifice ${x.what && typeof x.what === 'object' ? countedWords(x.what as ObjectSpec) : what}`;
    case 'destroy': return `destroy ${what}`;
    case 'exile': return `exile ${what}`;
    case 'bounce': return `return ${what} to ${x.to === 'hand' ? "its owner's hand" : `the ${String(x.to).replace('library_', '')} of its owner's library`}`;
    case 'tap': case 'untap': return `${x.kind} ${x.what && typeof x.what === 'object' ? countedWords(x.what as ObjectSpec) : what}`;
    case 'regenerate': case 'transform': return `${x.kind} ${what}`;
    case 'phase_out': return `${what} phases out`;
    case 'counter_spell': return `counter ${what}`;
    case 'gain_control': return `gain control of ${what}`;
    case 'pump': return `${what} gets ${sign(x.power as Amount)}/${sign(x.toughness as Amount)}`;
    case 'grant': return `${what} gains ${((x.keywords as string[]) ?? []).join(', ') || 'an ability'}`;
    case 'grant_player': return `${who}gain ${((x.keywords as string[]) ?? []).join(', ')}`;
    case 'create_token': return `${who}create ${tokenWords(x.token as never, n)}`;
    case 'add_counters': return `put ${n === 1 ? an(String(x.counter)) : `${amountWords(n)} ${x.counter}`} counter${s} on ${what || String(x.what ?? 'it').replace(/_/g, ' ')}`;
    case 'remove_counters': return `remove ${n === ('all' as unknown) ? 'all' : n === ('any_number' as unknown) ? 'any number of' : amountWords(n)} ${x.counter === 'any' ? '' : `${x.counter} `}counter${s} from ${what}`;
    case 'damage': return `deal ${amountWords(n)} damage to ${typeof x.to === 'object' ? specWords(x.to as ObjectSpec) : String(x.to).replace(/_/g, ' ')}`;
    // (A card in a library has no controller, 108.4: "a basic land card", never "a basic land you control".)
    case 'search_library': return `${who}search your library for ${x.what && typeof x.what === 'object' && (x.what as ObjectSpec).quantifier !== 'that' ? specWords({ ...(x.what as ObjectSpec), controller: undefined, zone: undefined }).replace(/( card)?$/, ' card') : what}`;
    case 'return_from_graveyard': return `return ${what}${/ from (a|your) graveyard\b/.test(what) || what === 'it' ? '' : ' from a graveyard'} to ${x.to === 'battlefield' ? 'the battlefield' : `your ${String(x.to)}`}`;
    case 'add_mana': return `add ${((x.produces as string[]) ?? []).join(x.choice === 'one_of' ? ' or ' : '') || (x.choice ? `mana (${String(x.choice).replace(/_/g, ' ')})` : 'mana')}`;
    case 'keyword_action':
      // "Suspect one of them": the action with what it is done to.
      if (x.name === 'suspect' && x.what) return `suspect ${(x.what as ObjectSpec).quantifier === 'one_of_those' ? 'one of them' : what}`;
      return `${String(x.name)}${x.param ? ` ${String(x.param)}` : ''}${typeof n === 'number' && n !== 1 ? ` ${n}` : ''}`;
    case 'attach': return `attach ${what} to ${specWords(x.to as ObjectSpec)}`;
    case 'fight': return `${specWords(x.a as ObjectSpec)} fights ${specWords(x.b as ObjectSpec)}`;
    case 'extra_turn': return `${who}take an extra turn`;
    case 'end_turn': return 'end the turn';
    case 'may': return `${who}may ${all(x.effects)}`;
    // "If its mana value is at most 3, return it to the battlefield; otherwise return it to your hand."
    case 'if': return (x.else as unknown[] | undefined)?.length ? `if ${conditionWords(x.condition as Condition)}, ${all(x.then)}; otherwise ${all(x.else)}` : all(x.then);
    case 'cast_now': return `${who}cast ${what} now, paying its costs`;
    case 'choose': return `choose ${what || 'one'}`;
    case 'for_each': return `for each ${typeof x.of === 'object' ? specWords({ ...(x.of as ObjectSpec), quantifier: 'a' }).replace(/^an? /, '') : String(x.of).replace(/^each_/, '').replace(/_/g, ' ')}: ${all(x.effects)}`;
    case 'becomes': {
      const is = [...((x.setTypes ?? x.addTypes ?? []) as string[])].reverse().join(' ');
      return is ? `make ${what} a ${is}` : `change what ${what} is`;
    }
    case 'unparsed': return String(x.text ?? 'what the card says');
    // "This can't be blocked except by creatures with haste this turn" (Gingerbrute): the exception is part of the rule.
    case 'rule': {
      const r = x.rule as { kind?: string; action?: string; what?: ObjectSpec; by?: ObjectSpec; who?: string } | undefined;
      if (r?.kind === 'control') return r.who === 'its_owner' ? `each player gains control of ${specWords(r.what)} they own` : `${whoWords(r.who) || 'another player '}gain control of ${specWords(r.what)}`;
      if (r?.kind !== 'cant' || r.action !== 'be_blocked') return 'rule';
      const subject = specWords(r.what);
      const turn = x.duration === 'end_of_turn' ? ' this turn' : '';
      if (!r.by) return `${subject} can't be blocked${turn}`;
      if (r.by.lacksKeyword) return `${subject} can't be blocked except by creatures with ${r.by.lacksKeyword}${turn}`;
      return `${subject} can't be blocked by ${specWords(r.by, true)}${turn}`;
    }
    case 'pay': return `pay ${((x.costs as { kind: string; amount?: number; mana?: string }[]) ?? []).map((c) => (c.kind === 'pay_life' ? `${c.amount} life` : c.kind === 'mana' ? String(c.mana) : c.kind.replace(/_/g, ' '))).join(', ')}`;
    case 'reflexive': return all(x.effects);
    case 'dig': return `${who}${x.reveal ? 'reveal' : 'look at'} the top ${amountWords(n)} card${s}`;
    case 'extra_combat': return 'get an extra combat phase';
    case 'copy_spell': return 'copy it';
    case 'lose_game': return `${who}lose the game`;
    case 'win_game': return `${who}win the game`;
    default: return x.kind.replace(/_/g, ' ');
  }
}
const sign = (a: Amount) => (typeof a === 'number' ? (a >= 0 ? `+${a}` : `−${-a}`) : `+${amountWords(a)}`);

/**
 * The words of each option of a choice: the card's own bullet lines when there is one per option
 * (700.2), else what each option does in plain words. Never bare effect names.
 */
export function optionWords(oracleText: string | null | undefined, options: import('../behaviour/types').Effect[][]): string[] {
  const lines = (oracleText ?? '').split('\n').filter((l) => /^\s*[•●]/.test(l)).map((l) => l.replace(/^\s*[•●]\s*/, ''));
  if (lines.length === options.length) return lines;
  return options.map((o, k) => o.map(effectWords).join(', then ') || `Option ${k + 1}`);
}
