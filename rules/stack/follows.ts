/**
 * What a question's answer decides besides itself (608.2c-d): the later effects that speak of it ("sacrifice a creature.
 * It deals damage equal to its power …", "choose a number. … that many …", "discard a card. If you do, …").
 *
 * One place for every question: the resolver keeps the instructions it is inside of (`Frame`), and the question says what
 * follows ("… Then: …"). Nothing is worked out until a question is really put to a player.
 */
import type { Ability, Effect, ObjectSpec } from '../behaviour/types';
import type { Question } from './resolve';

/** What an answer gives the rest of the ability to speak of. */
export type Gives =
  /** An object, or what was done to it: "it", "that card", "sacrificed this way", "that much". */
  | 'object'
  /** A number, "X" or "the chosen number". */
  | 'number'
  /** What an instruction that used the number did: "discard X cards, then draw that many", "… discarded this way". */
  | 'done'
  /** A colour, a type, a name: "of the chosen type". */
  | 'value'
  | 'player'
  /** Doing it at all: "if you do". */
  | 'did';

/** One list of effects being run, and where in it the resolver is. `of`: the effect it is a part of. */
export interface Frame { effects: readonly Effect[]; at: number; of?: Effect }

const THAT = new Set(['that', 'one_of_those', 'chosen_this_way']);
const DOER = /^(its_controller|its_owner)$/;
/** An instruction after which "it" is something else. */
const NEW_IT = new Set(['search_library', 'create_token', 'reveal_until', 'impulse', 'dig', 'mill', 'choose']);
const PICKED = new Set(['a', 'another', 'chosen', 'up_to', 'any_number', 'one_or_more', 'target', 'up_to_target', 'any_number_target', 'another_target', 'up_to_another_target']);

/** Whether something in an effect, a condition or an ability speaks of what the answer gave. */
export function reads(x: unknown, gives: ReadonlySet<Gives>): boolean {
  if (typeof x === 'string') return (gives.has('object') && DOER.test(x)) || (gives.has('number') && /^(chose_highest_number|not_lowest_number)$/.test(x)) || (gives.has('value') && (/^chosen_(type|color|name|creature_type|card_type)$/.test(x) || /\bthe chosen (type|colou?r|name|card)\b/i.test(x))) || (gives.has('player') && /^(chosen|that|other_chosen)_players?$/.test(x));
  if (!x || typeof x !== 'object') return false;
  if (Array.isArray(x)) return x.some((y) => reads(y, gives));
  return Object.entries(x).some(([k, v]) => {
    if (k === 'quantifier' && THAT.has(String(v))) return gives.has('object');
    if (k === 'ref' && typeof v === 'string') return ((gives.has('object') || gives.has('done')) && (v === 'that_much' || /_this_way$/.test(v))) || (gives.has('number') && /number_chosen$/.test(v));
    if (k === 'kind' && (v === 'did' || v === 'did_not')) return gives.has('did') || gives.has('object');
    if (k === 'kind' && (v === 'that_is' || v === 'discarded_this_way')) return gives.has('object');
    if ((k === 'exiledWith' || k === 'justMoved' || k === 'notChosenThisWay') && v) return gives.has('object');
    if ((k === 'ofChosen' || k === 'notOfChosen' || k === 'chosenName') && v) return gives.has('value');
    return reads(v, gives);
  });
}

/** What a question's answer gives, by its kind and the effect that asks it. */
export function givesOf(e: Effect, q: Pick<Question, 'kind'> & { among?: string[] }): ReadonlySet<Gives> {
  switch (q.kind) {
    case 'choose_objects': return q.among?.length && q.among.every((x) => /^p-?\d+$/.test(x)) ? new Set<Gives>(['player']) : new Set<Gives>(['object']);
    case 'search': case 'dig': return new Set<Gives>(['object']);
    case 'number': return new Set<Gives>(e.kind === 'choose' ? ['number'] : ['object', 'number']);
    case 'choose_option': return e.kind === 'choose' ? new Set<Gives>(['value']) : new Set<Gives>();
    // ("You may" with effects of its own says them itself.)
    case 'may': return 'optional' in e && e.optional ? new Set<Gives>(['did']) : new Set<Gives>();
    default: return new Set<Gives>();
  }
}

const DONE: ReadonlySet<Gives> = new Set<Gives>(['done']);

/** The later effects that speak of the answer, the nearest first: of this list, then of the ones it is a part of. */
export function follows(frames: readonly Frame[], gives: ReadonlySet<Gives>): Effect[] {
  const out: Effect[] = [];
  if (!gives.size) return out;
  let did = false;
  const asking = frames[frames.length - 1]?.effects[frames[frames.length - 1].at];
  for (let f = frames.length - 1; f >= 0; f--) {
    const { effects, at, of } = frames[f];
    const later = [...effects.slice(at + 1)];
    // "You may sacrifice a creature. If you do, …": what a yes sets off comes after the sacrifice.
    if (of?.kind === 'may' && of.effects === effects && of.ifDo) later.push({ kind: 'if', condition: { kind: 'did' }, then: of.ifDo } as Effect);
    for (const e of later) {
      // ("Choose a number. Discard that many. Draw a card for each discarded this way": the number decides the draw too.)
      const uses: boolean = reads(e, gives) || (did && reads(e, DONE));
      if (uses) out.push(e);
      if (gives.has('number') && !gives.has('object')) did = uses;
      // Another choice of the same kind: from here on "it" is that one (the "if you do" of this one has gone by).
      if (gives.has('object') && replaces(e)) return out;
      if ((gives.has('number') || gives.has('value')) && e.kind === 'choose' && asking?.kind === 'choose' && e.choice === asking.choice) return out;
    }
  }
  return out;
}

/** Whether after this effect "it" is another object. */
function replaces(e: Effect): boolean {
  const what = 'what' in e && e.what && typeof e.what === 'object' ? (e.what as ObjectSpec) : undefined;
  return NEW_IT.has(e.kind) || (!!what && PICKED.has(what.quantifier));
}

/** What a permanent does with something chosen for it as it enters or by one of its abilities (607.2d): its abilities that read it. */
export const readersOf = (abilities: readonly Ability[] | undefined, gives: ReadonlySet<Gives>): Ability[] =>
  (abilities ?? []).filter((a) => !(a.kind === 'replacement' && a.effect.kind === 'as_enters_choose') && !(a.kind === 'triggered' && a.effects.some((e) => e.kind === 'choose')) && reads(a, gives));
