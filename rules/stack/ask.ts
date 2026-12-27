/**
 * Questions as data (docs/ASK_DATA_DESIGN.md): beside its English sentence a question carries what the sentence is made
 * of, so a phone can write it in the player's language. The sentence stays the truth: the computer player, the logs and
 * older phones read that. The data never says more than the sentence does (see `publicAsk` for what others may read).
 */
import type { SeatId } from '@/game/types';
import type { Amount, Condition, Cost, Effect, ObjectSpec, Who } from '../behaviour/types';
import { effectsData, effectsWords, type WordsEnv } from './words';

/**
 * A value in a question:
 * a number or a name as it is (card names and mana are never translated); a word with a translation (`w`); several joined
 * (`all`: "a, b and c"); or some English words (`en`) with what they were made from: a description of objects, effects,
 * a condition, a cost. A phone that can't say one of those in its language shows the whole English sentence.
 */
export type AskParam =
  | string | number
  | { w: string }
  | { all: AskParam[]; or?: boolean }
  /** Sentences of their own, one after another (each with a space before it), or with `sep` between them. */
  | { said: Ask[]; sep?: string }
  /** A cost in the engine's words, when that is all there is ("2 life"). */
  | { cost: string }
  | { en: string; spec: ObjectSpec; /** Said in the plural, with no count in front. */ many?: boolean; /** Only the kind, with no article ("which land?"). */ bare?: boolean }
  | { en: string; costs: Cost[] }
  | { en: string; cond: Condition }
  | EffectsParam;

export interface EffectsParam {
  en: string; effects: Effect[];
  /** Whom the words are addressed to, when it isn't the ability's controller ("discard a card" to that opponent), with the controller's name then. */
  actor?: Who; you?: string;
  /** The name of "it", for the first `itFor` effects (after those, "it" is another object). */
  it?: string; itFor?: number;
}

export interface Ask {
  /** `table.askq.<key>` (or `table.ask.<key>`) on the phone; with `n` = 1, "<key>_one" when there is one. */
  key: string;
  p?: Record<string, AskParam>;
  /** The card that asks, in front ("Lab Looter — discard a card"). */
  src?: string;
  /** The player asked, in front, when it isn't the one whose phone shows it (set by the phone). */
  who?: string;
  /** Choosing for this player (Master Warcraft). */
  for?: string;
  /** Said before the question, in the engine's English: why the last answer was refused; what binds this one. */
  refused?: string;
  told?: string;
}

/** What every question may carry besides its sentence. `optionAsks`: the same for each of `options`, in their order (null: as written). */
export interface AskData {
  /** A trigger's player, asked before it is on the stack: what it does, what set it off, and which it is of the ones like it waiting now (a board wipe under Blood Artist). */
  trig?: { does: EffectsParam; about?: string; n: number; of: number };
  ask?: Ask; optionAsks?: (Ask | null)[];
  /** "Which applies first?" (616.1): the number each answer ends in (damage, counters), lowest and highest when more choices follow; beside `options`. */
  optionResults?: [number, number][];
  /** Cards a yes casts, with where they are: the engine says beside it which of them couldn't be cast now, and why (`noCast`). */
  casts?: Record<string, string>;
  /** They would be cast with this face up (712.11: "cast it transformed"). */
  castFace?: number;
  /** What the other seats read instead, when the question itself would tell them about a hidden card. */
  quiet?: { text: string; ask: Ask };
  noCast?: Record<string, string>;
  /** The cards this player has drawn or found so far in what is being done, by name: the table doesn't show them yet (121.2). */
  drawn?: string[];
  /** The names of the permanents offered that the table doesn't show yet (a token made in what is being done), by id: all public. */
  calls?: Record<string, string>;
  /** The cards milled so far in what is being done (anyone's, public): the table doesn't show them in the graveyard yet. */
  milled?: string[];
  /** The other cards revealed so far in what is being done, by name: everybody saw them, the table doesn't show them (701.20). */
  revealed?: string[];
  /** `milled` and `revealed` again, and the cards exiled face up from libraries, by the player whose cards they are (`milled` and `revealed` stay for older apps). */
  shownBy?: { seat: SeatId; how: ShownHow; names: string[] }[];
  /** What players asked the same thing before this one answered (101.4b): yes or no, or what they chose (public things only). */
  others?: { who: string; yes?: boolean; chose?: string[] }[];
  /** A new turn began in what is being done (502.3): these permanents of the player asked are untapped by now, though the table still shows them tapped. */
  untapped?: string[];
}

/** How everybody came to see a card: shown from a hand or library, or put from a library into exile or a graveyard. */
export type ShownHow = 'revealed' | 'exiled' | 'milled';

export const askKey = (key: string, p?: Record<string, AskParam>, more?: Omit<Ask, 'key' | 'p'>): Ask => ({ key, ...(p ? { p } : {}), ...(more ?? {}) });
/** The question itself, without what its answer decides besides ("… Then: …"): what it is to whoever answers by its key. */
export const askedFirst = (a: Ask | undefined): Ask | undefined => { const q = a?.key === 'thenAlso' || a?.key === 'thenAfter' || a?.key === 'mattersFor' ? a.p?.ask : undefined; return q && typeof q === 'object' && 'said' in q && q.said.length === 1 ? askedFirst(q.said[0]) : a; };
/** The same of its English text: up to what the answer decides besides. */
export const ownWords = (text: string): string => text.replace(/\.?\s*(?:\bThen: |\bIt matters for: )[\s\S]*$/, '');
export const word = (w: string): AskParam => ({ w });
export const colourAsk = (colour: string): Ask => askKey('opt.colour', { colour: word(colour.toLowerCase()) });
/** What is divided: "damage", "+1/+1 counters". */
export const thingsOf = (what: string): AskParam => { const m = /^(.+) counters$/.exec(what); return m ? { said: [askKey('counters', { counter: m[1] })], sep: '' } : word(what); };
/** What is about to happen to something: "2 damage to Bear", "3 +1/+1 counter(s) on Bear". */
export const eventOf = (what: string): AskParam => {
  const m = /^milling (\d+) cards?$/.exec(what), l = /^(\d+) life$/.exec(what);
  if (m || l) return { said: [m ? askKey('millCards', { n: Number(m[1]) }) : askKey('lifeOf', { x: Number(l![1]) })], sep: '' };
  const d = /^(\d+) damage to (.+)$/.exec(what), c = /^(\d+) (.+) counter\(s\) on (.+)$/.exec(what);
  return d ? { said: [askKey('damageTo', { x: Number(d[1]), to: d[2] })], sep: '' } : c ? { said: [askKey('countersTo', { x: Number(c[1]), counter: c[2], to: c[3] })], sep: '' } : what;
};
/** The kind of permanent asked for, as a word: "sacrifice which lands?"; a creature type stays as it is. */
export const kindOf = (kind: string, many = false): AskParam => ({ en: many ? `${kind}s` : kind, spec: /^[a-z]/.test(kind) ? { quantifier: 'a', types: [kind] } : { quantifier: 'a', subtypes: [kind] }, bare: true, ...(many ? { many } : {}) });
/** What effects do, in the words the sentence uses (`en`, when it changed them a little) and as data. */
export const doing = (effects: Effect[] | undefined, env: WordsEnv = {}, it?: string, en = effectsWords(effects, env)): EffectsParam => {
  const d = effectsData(effects ?? [], env);
  return { en, effects: d.effects, ...(env.actor && env.actor !== 'you' ? { actor: env.actor, ...(env.you ? { you: env.you } : {}) } : {}), ...(it ? { it, itFor: d.fresh } : {}) };
};
/** A cost with its amounts worked out. */
export const costsParam = (en: string, costs: Cost[], amount: (a: Amount) => number | null): AskParam => ({
  en, costs: costs.map((c) => ('amount' in c && c.amount !== undefined && typeof c.amount === 'object' ? { ...c, amount: amount(c.amount) ?? c.amount } as Cost : c)),
});

/**
 * Choosing objects for an instruction ("sacrifice a creature", "return a land to its owner's hand"): `verb` as the
 * question has it, `what` the objects as wanted. Undefined when there is no effect that says it.
 */
export function verbAsk(verb: string, now: Effect | null, what: ObjectSpec, en: string, key: 'do' | 'may', src: string): Ask | undefined {
  const plain: Record<string, Effect> = {
    choose: { kind: 'choose', who: 'you', choice: 'object', what }, sacrifice: { kind: 'sacrifice', what } as Effect,
    'exile {}': { kind: 'exile', what } as Effect, 'destroy {}': { kind: 'destroy', what }, 'untap {}': { kind: 'untap', what }, 'transform {}': { kind: 'transform', what } as Effect,
    'phase out {}': { kind: 'phase_out', what } as Effect,
    "return {} to its owner's hand": { kind: 'bounce', what, to: 'hand' } as Effect,
    'put onto the battlefield': { kind: 'move', what, to: 'battlefield' } as Effect, 'put onto the battlefield tapped': { kind: 'move', what, to: 'battlefield', tapped: true } as Effect,
    'put onto the battlefield tapped and attacking': { kind: 'move', what, to: 'battlefield', tapped: true, attacking: 'that_player' } as Effect, 'put into the hand': { kind: 'move', what, to: 'hand' } as Effect,
    'put on the bottom of the library': { kind: 'move', what, to: 'library_bottom' } as Effect, 'put on top of the library': { kind: 'move', what, to: 'library_top' } as Effect,
    'put into graveyard': { kind: 'move', what, to: 'graveyard' } as Effect, 'put into exile': { kind: 'exile', what } as Effect,
  };
  const own = now && 'what' in now && (now.kind === 'add_counters' || now.kind === 'keyword_action' || now.kind === 'gain_control' || (now.kind === 'return_from_graveyard' && verb === 'return')) && verb.includes(now.kind === 'return_from_graveyard' ? 'return' : '{}') ? { ...now, what } as Effect : null;
  const effect = plain[verb] ?? own;
  return effect ? askKey(key, { do: { en, effects: [effect] } }, { src }) : undefined;
}

/**
 * The data as the other seats may read it, beside the sentence `publicWords` made for them: `scrub` puts "a card" in
 * place of a hidden card's name. Null when words made of rules (a description, effects) would have to change: the data
 * behind them can't be scrubbed, so the others get the English sentence only.
 */
export function publicAsk(ask: Ask | undefined, scrub: (s: string) => string): Ask | null {
  if (!ask) return null;
  const value = (v: AskParam): AskParam | null => {
    if (typeof v === 'number') return v;
    if (typeof v === 'string') { const s = scrub(v); return s === v ? v : /^an? card$/i.test(s) ? { w: 'aCard' } : null; }
    if ('w' in v) return v;
    if ('cost' in v) return scrub(v.cost) === v.cost ? v : null;
    if ('said' in v) { const said = v.said.map((a) => publicAsk(a, scrub)); return said.every((x): x is Ask => x !== null) ? { ...v, said } : null; }
    if ('all' in v) { const all = v.all.map(value); return all.every((x): x is AskParam => x !== null) ? { ...v, all } : null; }
    // (Names travel beside an effect's words too: "it".)
    return scrub(v.en) === v.en && (!('it' in v) || !v.it || scrub(v.it) === v.it) ? v : null;
  };
  const p: Record<string, AskParam> = {};
  for (const [k, v] of Object.entries(ask.p ?? {})) { const x = value(v); if (x === null) return null; p[k] = x; }
  for (const s of [ask.src, ask.refused, ask.told]) if (s && scrub(s) !== s) return null;
  return { ...ask, ...(ask.p ? { p } : {}) };
}
