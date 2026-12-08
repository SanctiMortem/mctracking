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
  if (noun) bits.push(many ? plural(noun) : noun);
  const who = s.controller === 'you' ? ' you control' : s.controller === 'opponent' ? ' an opponent controls' : '';
  const stat = s.stat ? ` with ${s.stat.stat.replace('_', ' ')} ${s.stat.op} ${amountWords(s.stat.value)}` : '';
  const body = `${bits.join(' ')}`.trim();
  const q = many ? '' : s.quantifier === 'each' || s.quantifier === 'another_each' ? 'each ' : s.quantifier === 'another' ? 'another ' : /target/.test(s.quantifier) ? 'target ' : /^[aeiou]/i.test(body) ? 'an ' : 'a ';
  const where = s.zone === 'hand' && s.controller === 'you' ? ' card from your hand' : s.zone === 'graveyard' ? ' card from a graveyard' : '';
  return `${q}${body}${where}${where ? '' : who}${stat}`.replace(/\s+/g, ' ').trim();
}

/** "3", "X", "the number of creatures you control", "its power", "that much". */
export function amountWords(a: Amount | undefined): string {
  if (a === undefined) return 'some';
  if (typeof a === 'number' || a === 'X') return String(a);
  if ('countOf' in a) return `the number of ${specWords(a.countOf, true)}`;
  if ('stat' in a && 'of' in a) return `${a.of.quantifier === 'this' ? "this's" : 'its'} ${a.stat.replace('_', ' ')}`;
  if ('aggregate' in a) return `the ${a.aggregate} ${a.stat.replace('_', ' ')} among ${specWords(a.among, true)}`;
  if ('counters' in a) return typeof a.on === 'string' ? `the number of ${a.counters} counters ${a.on === 'you' ? 'you have' : `${a.on.replace(/_/g, ' ')} has`}` : `the number of ${a.counters} counters on ${specWords(a.on)}`;
  if ('ref' in a) return a.ref.replace(/_/g, ' ');
  if ('multiply' in a) return `${amountWords(a.multiply)} × ${a.by}`;
  if ('sum' in a) return a.sum.map(amountWords).join(' + ');
  if ('text' in a) return a.text;
  if ('countPlayers' in a) return `the number of ${a.countPlayers}`;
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
      const n = x.atLeast !== undefined ? `${x.atLeast} or more ` : x.fewerThan !== undefined ? `fewer than ${x.fewerThan} ` : x.exactly !== undefined ? `exactly ${x.exactly} ` : '';
      return `${x.who === 'you' ? 'you control' : `${String(x.who).replace(/_/g, ' ')} controls`} ${n}${specWords({ ...x.what, quantifier: 'a', controller: undefined }, !!n)}`.replace(/ a /, ' ');
    }
    case 'compare': return `${amountWords(k.left as Amount)} ${OPS[String(k.op)] ?? k.op} ${amountWords(k.right as Amount)}`;
    case 'text': return String(k.text ?? 'what the card says');
    case 'not': return `not ${conditionWords(k.of as Condition)}`;
    case 'and': return (k.of as Condition[]).map(conditionWords).join(' and ');
    case 'or': return (k.of as Condition[]).map(conditionWords).join(' or ');
    case 'that_is': return `it is ${specWords({ ...(k.what as ObjectSpec), quantifier: 'a' })}`;
    case 'this_turn': return `${String((k.event as { on?: string })?.on ?? 'it').replace(/_/g, ' ')} happened this turn`;
    default: return k.kind.replace(/_/g, ' ');
  }
}

/** What an effect does, in a few words, for "do it?" questions ("put a creature card onto the battlefield"). */
export function effectWords(e: import('../behaviour/types').Effect): string {
  const x = e as { kind: string } & Record<string, unknown>;
  const what = x.what && typeof x.what === 'object' ? specWords(x.what as ObjectSpec) : '';
  switch (x.kind) {
    case 'move': return `put ${what} onto the ${String(x.to).replace(/_/g, ' ')}${x.tapped ? ' tapped' : ''}${x.attacking ? ' and attacking' : ''}`;
    case 'draw': return `draw ${amountWords(x.amount as Amount)} card${x.amount === 1 ? '' : 's'}`;
    case 'gain_life': return `gain ${amountWords(x.amount as Amount)} life`;
    case 'lose_life': return `lose ${amountWords(x.amount as Amount)} life`;
    case 'sacrifice': return `sacrifice ${what}`;
    case 'destroy': return `destroy ${what}`;
    case 'exile': return `exile ${what}`;
    case 'create_token': return `create ${amountWords(x.amount as Amount)} ${(x.token as { name?: string })?.name ?? ''} token${x.amount === 1 ? '' : 's'}`;
    case 'add_counters': return `put ${amountWords(x.amount as Amount)} ${x.counter} counter${x.amount === 1 ? '' : 's'} on ${what}`;
    case 'damage': return `deal ${amountWords(x.amount as Amount)} damage`;
    case 'search_library': return `search your library for ${what}`;
    case 'pay': return `pay ${((x.costs as { kind: string; amount?: number }[]) ?? []).map((c) => (c.kind === 'pay_life' ? `${c.amount} life` : c.kind.replace(/_/g, ' '))).join(', ')}`;
    default: return x.kind.replace(/_/g, ' ');
  }
}
