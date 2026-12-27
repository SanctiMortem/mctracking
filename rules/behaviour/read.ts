/**
 * Oracle text → CardBehaviour, automatically (source 'reader').
 *
 * A pattern reader, not a full grammar: it understands the most common
 * phrasings (draw, damage, life, destroy/exile/bounce, counters, pumps,
 * tokens, mana, land search, the usual triggers, costs and anthems) and
 * leaves everything else as `unparsed` text. It never guesses: a sentence it
 * doesn't fully understand stays unparsed, so the table falls back to manual
 * play there instead of doing something wrong.
 *
 * The reader's job is to make the first draft; the council and players
 * confirm or fix it (docs/RULES_ENGINE_PLAN.md §4.3). Its coverage on real
 * decks is the number that tells us how much confirming is left.
 */
import { abilityLines, dropAbilityWord } from '../oracle/analyze';
import type { Ability, Amount, CardBehaviour, Condition, Cost, Effect, ObjectSpec, StaticEffect, TriggerEvent, Who } from './types';

// ─── Words ────────────────────────────────────────────────────────────────────

const NUMBER_WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
};

export function readNumber(word: string): Amount | null {
  const w = word.toLowerCase();
  if (w in NUMBER_WORDS) return NUMBER_WORDS[w];
  if (/^\d+$/.test(w)) return Number(w);
  if (w === 'x') return 'X';
  return null;
}

const CARD_TYPES = ['artifact', 'battle', 'creature', 'enchantment', 'instant', 'land', 'planeswalker', 'sorcery', 'kindred'];
const NOUNS = ['permanent', 'card', 'spell'];
const COLORS = ['white', 'blue', 'black', 'red', 'green', 'colorless', 'multicolored'];
/** Subtypes the reader recognises in object phrases (card text capitalises them; phrases arrive lower-cased). */
const SUBTYPES = ['plains', 'island', 'swamp', 'mountain', 'forest', 'desert', 'gate', 'cave', 'treasure', 'food', 'clue', 'aura', 'equipment', 'vehicle', 'saga'];
/** Capitalised words that start sentences and are not creature types. */
const NOT_A_TYPE = new Set(['players', 'player', 'opponents', 'opponent', 'you', 'your', 'they', 'it', 'its', 'damage', 'each', 'all', 'that', 'those', 'these', 'this', 'if', 'when', 'whenever', 'at', 'as', 'until', 'counters', 'abilities', 'mana', 'life', 'spells', 'cards', 'tokens', 'other', 'another', 'target', 'up', 'any', 'creatures', 'permanents', 'lands', 'artifacts', 'enchantments', 'planeswalkers', 'nontoken', 'noncreature', 'nonland', 'legendary', 'basic', 'snow', 'tapped', 'untapped', 'attacking', 'blocking', 'enchanted', 'equipped', 'face-down', 'face-up', 'white', 'blue', 'black', 'red', 'green', 'colorless', 'multicolored', 'commander', 'instant', 'sorcery', 'the', 'a', 'an', 'one', 'two', 'three', 'activated', 'triggered', 'historic', 'modified']);
const SELF = /\bthis (?:creature|artifact|land|enchantment|permanent|spell|equipment|aura|vehicle|planeswalker|card|saga|battle|spacecraft|planet)\b/gi;

/** Replace the card's own name and "this creature"-style references with "this". */
export function normaliseSelf(text: string, cardName: string, typeLine = ''): string {
  let t = text;
  const names = [cardName, cardName.split(', ')[0], cardName.split(' // ')[0]].filter((n) => n.length > 2);
  // A legendary card is also called by the first part of its name: "Kang" for "Kang the Conqueror" (201.5c).
  const short = /\bLegendary\b/.test(typeLine) ? cardName.match(/^([A-Z][\w'-]+) the /) : null;
  if (short && short[1].length > 2 && short[1] !== 'The') names.push(short[1]);
  // (Whole words only: a card called "Prolif" doesn't lose the start of "Proliferate".)
  for (const n of [...new Set(names)].sort((a, b) => b.length - a.length)) t = t.replace(new RegExp(`(^|[^A-Za-z0-9])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9])`, 'g'), '$1this');
  // Legendary characters are "he"/"she": "put a counter on him", "return her to the battlefield".
  return t.replace(SELF, 'this').replace(/’/g, "'").replace(/\b(on|return|exile|sacrifice|untap|tap|transform) (?:him|her)\b/g, '$1 this');
}

/**
 * Specs read from a bare "it". Whether "it" is the card or the object just talked about depends on
 * the sentence before (608.2c), so the reader decides once the whole ability is read (`resolveIt`).
 */
const IT_REFS = new WeakSet<object>();
const THEY_REFS = new WeakSet<object>();
function itSpec(): ObjectSpec {
  const o: ObjectSpec = { quantifier: 'this' };
  IT_REFS.add(o);
  return o;
}

// ─── Object phrases ───────────────────────────────────────────────────────────

/**
 * "target nonland permanent an opponent controls", "each creature you control",
 * "up to two target creatures", "another target creature card from your graveyard".
 * Returns null when any word is left over.
 */
export function readObject(phrase: string): ObjectSpec | null {
  // Creature types aren't in the word list: a capitalised word ("Bears", "Elves") is one, as printed.
  // A sentence starts with a capital whatever the word is, so a first word counts only when it isn't an ordinary one.
  const capitalised = new Set((phrase.match(/\b[A-Z][a-z]+(?:-[a-z]+)?\b/g) ?? []).map((w) => w.toLowerCase()).filter((w) => !NOT_A_TYPE.has(w)));
  let p = phrase.trim().toLowerCase().replace(/\.$/, '');
  if (p === 'it') return itSpec();
  if (p === 'that card' || p === 'those cards') return { quantifier: 'that' };
  // "they", "those creatures": the group the instruction before was about (see `resolveIt`).
  if (p === 'they' || p === 'them' || p === 'those creatures' || p === 'those permanents') { const o: ObjectSpec = { quantifier: 'that' }; THEY_REFS.add(o); return o; }
  if (p === 'this') return { quantifier: 'this' };
  // "your commander" (903.3): wherever it is, so it is yours by owner.
  if (p === 'your commander') return { quantifier: 'a', is: ['commander'], owner: 'you' };
  const that = p.match(/^that (creature|permanent|artifact|land|enchantment|planeswalker)$/);
  if (that) return that[1] === 'permanent' ? { quantifier: 'that' } : { quantifier: 'that', types: [that[1]] };
  if (p === 'all graveyards') return { quantifier: 'each', noun: 'graveyard' };
  if (p === "target player's graveyard") return { quantifier: 'target', noun: 'graveyard', owner: 'target_player' };
  const enchanted = p.match(/^enchanted (land|artifact|forest|island|swamp|mountain|plains)$/);
  if (enchanted) {
    return CARD_TYPES.includes(enchanted[1])
      ? { quantifier: 'enchanted', types: [enchanted[1]] }
      : { quantifier: 'enchanted', types: ['land'], subtypes: [capitalFirst(enchanted[1])] };
  }
  if (p === 'equipped creature') return { quantifier: 'equipped', types: ['creature'] };
  if (p === 'enchanted creature' || p === 'enchanted permanent') {
    return { quantifier: 'enchanted', ...(p.endsWith('creature') ? { types: ['creature'] } : {}) };
  }

  const spec: ObjectSpec = { quantifier: 'target' };
  let barePlural = false;
  let sawPlural = false;
  let m: RegExpMatchArray | null;
  if (p.startsWith('this or another ')) {
    spec.quantifier = 'this_or_another';
    p = p.slice('this or another '.length);
  } else if ((m = p.match(/^up to (\w+) target /))) {
    const n = readNumber(m[1]);
    if (n === null) return null;
    spec.quantifier = 'up_to_target';
    spec.count = n as number | 'X';
    p = p.slice(m[0].length);
  } else if ((m = p.match(/^(\w+) target /)) && readNumber(m[1]) !== null && m[1] !== 'a') {
    spec.count = readNumber(m[1]) as number | 'X';
    p = p.slice(m[0].length);
  } else if (p.startsWith('another target ')) {
    spec.quantifier = 'another_target';
    p = p.slice('another target '.length);
  } else if (p.startsWith('target ')) {
    p = p.slice('target '.length);
  } else if (p.startsWith('each other ') || p.startsWith('all other ')) {
    spec.quantifier = 'another_each';
    p = p.replace(/^(each|all) other /, '');
  } else if (p.startsWith('each ') || p.startsWith('all ')) {
    spec.quantifier = 'each';
    p = p.replace(/^(each|all) /, '');
  } else if (p.startsWith('other ')) {
    spec.quantifier = 'another_each';
    p = p.slice('other '.length);
  } else if (p.startsWith('another ')) {
    spec.quantifier = 'another';
    p = p.slice('another '.length);
  } else if ((m = p.match(/^an? /))) {
    spec.quantifier = 'a';
    p = p.slice(m[0].length);
  } else {
    // A bare plural: "creatures you control", "Dragons you control", "attacking creatures".
    spec.quantifier = 'each';
    barePlural = true;
  }

  // Trailing controller / zone.
  const suffixes: [RegExp, (s: ObjectSpec) => void][] = [
    [/ you control$/, (s) => (s.controller = 'you')],
    [/ you don't control$/, (s) => (s.controller = 'opponent')],
    [/ (?:an opponent|your opponents) controls?$/, (s) => (s.controller = 'opponent')],
    // "each creature target player controls": the player is the target (115.1); "that player controls": the one the ability is about.
    [/ target player controls$/, (s) => (s.controller = 'target_player')],
    [/ that player controls$/, (s) => (s.controller = 'that_player')],
    [/ from your graveyard$/, (s) => ((s.zone = 'graveyard'), (s.controller = 'you'))],
    [/ in your graveyard$/, (s) => ((s.zone = 'graveyard'), (s.controller = 'you'))],
    [/ from a graveyard$| in a graveyard$/, (s) => (s.zone = 'graveyard')],
    [/ from your hand$| in your hand$/, (s) => ((s.zone = 'hand'), (s.controller = 'you'))],
    // "each green creature that entered this turn" (Oran-Rief), "… that came under your control this turn".
    [/ that entered(?: the battlefield)? this turn$/, (s) => (s.enteredThisTurn = true)],
    [/ that came under your control this turn$/, (s) => ((s.controlledThisTurn = true), (s.controller = 'you'))],
  ];
  // Restrictions that trail the phrase, in any order: "… you control with power 4 or greater".
  for (let again = true; again; ) {
    again = false;
    if (/ of the chosen type$/.test(p)) {
      spec.ofChosen = 'creature_type';
      p = p.replace(/ of the chosen type$/, '');
      again = true;
    }
    const st = p.match(/ with (power|toughness|mana value) (\d+|x)(?: or (greater|less))?$/);
    if (st) {
      const value = st[2] === 'x' ? 'X' : Number(st[2]);
      spec.stat = { stat: st[1].replace(' ', '_') as 'power', op: st[3] === 'greater' ? '>=' : st[3] === 'less' ? '<=' : '==', value };
      p = p.slice(0, st.index);
      again = true;
    }
    // "… with total power and toughness 5 or less": the two added together.
    const tot = p.match(/ with total power and toughness (\d+) or (greater|less)$/);
    if (tot) {
      spec.stat = { stat: 'power_and_toughness', op: tot[2] === 'greater' ? '>=' : '<=', value: Number(tot[1]) };
      p = p.slice(0, tot.index);
      again = true;
    }
    for (const [re, set] of suffixes) {
      if (re.test(p)) {
        set(spec);
        p = p.replace(re, '');
        again = true;
      }
    }
  }

  // Type words: "nonland permanent", "artifact or enchantment", "creature or planeswalker", "creature card".
  const words = p.split(/\s+/);
  const not: string[] = [];
  const all: string[] = [];
  const any: string[] = [];
  let sawOr = false;
  // "artifacts and enchantments", "artifacts, creatures, and enchantments": a list of card types means any of them
  // (an "artifact creature" is both: two type words side by side).
  let sawAnd = false, lastWasType = false, sepSince = false, sideBySide = false;
  // "a creature or Spacecraft card" (a card type or a subtype) is not one flat filter: such a phrase is not read.
  let before: 'type' | 'sub' | null = null;
  let orAfter: 'type' | 'sub' | null = null;
  const seen = (k: 'type' | 'sub'): boolean => { const bad = orAfter !== null && orAfter !== k; orAfter = null; before = k; return bad; };
  for (const raw of words) {
    const bare = raw.replace(/,$/, '');
    const w = bare.replace(/s$/, (s) => (bare.endsWith('ss') ? s : ''));
    if (w !== bare || bare.endsWith('ves')) sawPlural = true;
    const sub = SUBTYPES.includes(bare) ? bare : SUBTYPES.includes(w) ? w : null;
    if (sub) {
      if (seen('sub')) return null;
      (spec.subtypes ??= []).push(capitalFirst(sub));
      continue;
    }
    if (COLORS.includes(w)) {
      (spec.colors ??= []).push(w);
      continue;
    }
    if (w === 'or') {
      sawOr = true;
      orAfter = before;
      continue;
    }
    if (w === 'and') { sawAnd = true; sepSince = true; continue; }
    const non = w.match(/^non-?(\w+)$/);
    if (non && non[1] === 'token') {
      (spec.is ??= []).push('nontoken');
    } else if (non && (non[1] === 'basic' || non[1] === 'legendary' || non[1] === 'snow')) {
      (spec.notSupertypes ??= []).push(non[1]);
    } else if (non && raw.includes('-') && capitalised.has(non[1])) {
      // "non-Toy creatures": not that creature type.
      (spec.notSubtypes ??= []).push(capitalFirst(non[1]));
    } else if (non && CARD_TYPES.includes(non[1])) {
      not.push(non[1]);
    } else if (CARD_TYPES.includes(w)) {
      if (seen('type')) return null;
      (sawOr ? any : all).push(w);
      if (lastWasType && !sepSince) sideBySide = true;
      lastWasType = true; sepSince = raw.endsWith(',');
    } else if (w === 'card' && spec.noun === 'permanent') {
      // "permanent card" (110.4b): a card that isn't an instant or sorcery.
      spec.noun = 'card';
      not.push('instant', 'sorcery');
    } else if (bare === 'face-down') {
      (spec.is ??= []).push('face_down');
    } else if (bare === 'face-up') {
      (spec.is ??= []).push('face_up');
    } else if (NOUNS.includes(w)) {
      spec.noun = w as ObjectSpec['noun'];
    } else if (w === 'token') {
      (spec.is ??= []).push('token');
    } else if (w === 'commander') {
      // "target commander", "a commander you control", "commander creature" (903.3).
      (spec.is ??= []).push('commander');
    } else if (words.length > 1 && (w === 'legendary' || w === 'basic' || w === 'snow')) {
      (spec.supertypes ??= []).push(w);
    } else if (words.length > 1 && (w === 'tapped' || w === 'untapped' || w === 'attacking' || w === 'blocking' || w === 'goaded' || w === 'suspected' || w === 'renowned' || w === 'monstrous')) {
      // ("goaded creatures", "all suspected creatures": 701.15, 701.60.)
      (spec.is ??= []).push(w);
    } else if ((capitalised.has(bare) || capitalised.has(w)) && /^[a-z]+(?:-[a-z]+)?$/.test(bare)) {
      // "Bears" → Bear, "Elves" → Elf, "Wolves" → Wolf.
      if (seen('sub')) return null;
      const one = bare.endsWith('ves') ? `${bare.slice(0, -3)}f` : bare.endsWith('s') && !bare.endsWith('ss') ? bare.slice(0, -1) : bare;
      (spec.subtypes ??= []).push(capitalFirst(one));
    } else {
      return null;
    }
  }
  if (sawOr && all.length + any.length > 0) {
    // "artifact or enchantment": the first word went to `all` before we saw "or".
    spec.anyTypes = [...all, ...any];
  } else if (sawAnd && all.length > 1) {
    // "artifact creatures and lands" mixes both meanings: not one flat filter, so it is not read.
    if (sideBySide) return null;
    spec.anyTypes = all;
  } else if (all.length) {
    spec.types = all;
  }
  if (not.length) spec.notTypes = not;
  if (!spec.types && !spec.anyTypes && !spec.noun && !spec.subtypes && !spec.is?.includes('token') && !spec.is?.includes('commander')) return null;
  if (barePlural && !sawPlural) return null;
  // "permanents of the chosen type" is a card type; "creatures of the chosen type" a creature type.
  if (spec.ofChosen === 'creature_type' && spec.noun === 'permanent' && !spec.types && !spec.anyTypes) spec.ofChosen = 'card_type';
  return spec;
}

function who(phrase: string): Who | null {
  const p = phrase.toLowerCase().trim();
  const map: Record<string, Who> = {
    you: 'you', 'each opponent': 'each_opponent', 'each player': 'each_player',
    'target player': 'target_player', 'target opponent': 'target_opponent', 'its controller': 'controller_of_target',
    'that player': 'that_player', 'its owner': 'owner_of_target', "that creature's controller": 'its_controller',
    'defending player': 'defending_player', "the player or planeswalker it's attacking": 'defending_player',
    "that permanent's controller": 'its_controller', "that land's controller": 'its_controller', 'they': 'that_player', 'them': 'that_player',
  };
  return map[p] ?? null;
}

// ─── Effects ──────────────────────────────────────────────────────────────────

type Reader = (s: string) => Effect | null;

/** "twice", "three times", "X times" → a number of times. */
function timesWord(w: string | undefined): Amount | null {
  if (!w) return 1;
  if (/^twice$/i.test(w)) return 2;
  if (/^that many times$/i.test(w)) return { ref: 'that_much' };
  if (/^once$/i.test(w)) return 1;
  const m = w.match(/^(\w+) times$/i);
  return m ? readNumber(m[1]) : null;
}

/** The object doing a keyword action: "it", "this", "target creature you control", "up to one target creature". */
const actor = (p: string): ObjectSpec | null => (/^it$/i.test(p) ? itSpec() : /^(this|he|she)$/i.test(p) ? { quantifier: 'this' } : /^that creature$/i.test(p) ? { quantifier: 'that', types: ['creature'] } : readObject(p));

/**
 * Keyword actions (701): investigate, proliferate, populate, adapt, monstrosity, amass, connive,
 * explore, goad, fight, the monarch, the initiative, venture, manifest. The engine does them
 * (rules/stack/resolve.ts); `rule` is the CR number.
 */
const KEYWORD_ACTION_READERS: Reader[] = [
  (s) => {
    const m = s.match(/^incubate (\w+)$/i);
    const n = m && readNumber(m[1]);
    return n === null || !m ? null : { kind: 'keyword_action', name: 'incubate', who: 'you', amount: n, rule: '701.53' };
  },
  (s) => {
    const m = s.match(/^(investigate|proliferate|populate)(?: (twice|once|that many times|\w+ times))?$/i);
    const n = m && timesWord(m[2]);
    if (!m || n === null) return null;
    const rule = { investigate: '701.16', proliferate: '701.34', populate: '701.36' }[m[1].toLowerCase()]!;
    return { kind: 'keyword_action', name: m[1].toLowerCase(), who: 'you', rule, ...(n !== 1 ? { amount: n } : {}) };
  },
  (s) => {
    const m = s.match(/^(adapt|monstrosity) (\w+)$/i);
    const n = m && readNumber(m[2]);
    if (!m || n === null) return null;
    return { kind: 'keyword_action', name: m[1].toLowerCase(), amount: n, what: { quantifier: 'this' }, rule: m[1].toLowerCase() === 'adapt' ? '701.46' : '701.37' };
  },
  (s) => {
    // "Amass Zombies 2" (and the older "Amass 2", which means Zombies).
    const m = s.match(/^amass (?:([A-Z]\w+) )?(\w+)$/);
    const n = m && readNumber(m[2]);
    if (!m || n === null) return null;
    return { kind: 'keyword_action', name: 'amass', param: m[1] ?? 'Zombies', amount: n, who: 'you', rule: '701.47' };
  },
  (s) => {
    const m = s.match(/^(.+?) (connives|explores)(?: (twice|\w+ times))?(?: again)?$/i);
    const what = m && actor(m[1]);
    const n = m && timesWord(m[3]);
    if (!m || !what || n === null) return null;
    const name = m[2].toLowerCase() === 'connives' ? 'connive' : 'explore';
    return { kind: 'keyword_action', name, what, rule: name === 'connive' ? '701.50' : '701.44', ...(n !== 1 ? { amount: n } : {}) };
  },
  (s) => {
    const m = s.match(/^goad (.+)$/i);
    const what = m && actor(m[1]);
    return what ? { kind: 'keyword_action', name: 'goad', what, rule: '701.15' } : null;
  },
  (s) => {
    const m = s.match(/^(?:have )?(.+?) fights? (.+)$/i);
    const a = m && actor(m[1]);
    const b = m && actor(m[2]);
    return a && b ? { kind: 'fight', a, b } : null;
  },
  (s) => (/^you become the monarch$/i.test(s) ? { kind: 'keyword_action', name: 'monarch', who: 'you', rule: '724' } : null),
  (s) => (/^this(?: creature| permanent)? becomes prepared$/i.test(s) ? { kind: 'keyword_action', name: 'prepared', who: 'you', rule: '723.3a' } : null),
  (s) => (/^you take the initiative$/i.test(s) ? { kind: 'keyword_action', name: 'initiative', who: 'you', rule: '725' } : null),
  (s) => (/^venture into the dungeon$/i.test(s) ? { kind: 'keyword_action', name: 'venture', who: 'you', rule: '701.49' } : null),
  (s) => {
    const m = s.match(/^manifest (?:the top card of your library|(dread))(?: (twice))?$/i);
    if (!m) return null;
    return { kind: 'keyword_action', name: m[1] ? 'manifest dread' : 'manifest', who: 'you', rule: m[1] ? '701.62' : '701.40', ...(m[2] ? { amount: 2 } : {}) };
  },
  (s) => {
    // 701.66a: "Earthbend N" targets a land you control.
    const m = s.match(/^earthbend (\w+)$/i);
    const n = m && readNumber(m[1]);
    if (!m || n === null || n === undefined) return null;
    return { kind: 'keyword_action', name: 'earthbend', amount: n, what: { quantifier: 'target', types: ['land'], controller: 'you' }, rule: '701.66' };
  },
];

const KEYWORDS_GRANTABLE =
  'flying|first strike|double strike|deathtouch|haste|hexproof|indestructible|lifelink|menace|reach|trample|vigilance|shroud|infect|wither|fear|intimidate|skulk|persist|undying|defender|prowess|myriad|melee|dethrone|exalted|horsemanship|shadow|flanking|changeling|ward \\{\\d+\\}';

/** Keywords a token is created with. */
const TOKEN_KEYWORDS = `${KEYWORDS_GRANTABLE}|defender|prowess|flash|changeling|decayed|persist|undying|myriad|riot|mentor|training|exalted|devoid|banding|flanking|shadow|horsemanship|toxic \\d+|annihilator \\d+|afflict \\d+`;

/** "return it to the battlefield [tapped] [and] [transformed] under its owner's control": from where depends on what came before. */
const RETURN_IT = /^return (?:it|this|him|her|that card|that creature|those cards|them|that permanent) to the battlefield( tapped)?(?: and)?( transformed)? under (its owner's|their owners?'s?|his owner's|her owner's|your) control$/i;
/** True while reading the effects of "When this dies, …": "return it" then means from the graveyard. */
let readingDiesSelf = false;
/** Reading the effects of "when [another object] dies": "return that card to the battlefield" is from the graveyard. */
let readingDiesOther = false;
/** Reading the effects of "when this is put into a graveyard": "return it" is from the graveyard. */
let readingSelfToGraveyard = false;
/** The keyword list of the card being read, for abilities quoted inside effects. */
let activeCtx: ReaderContext | null = null;

/**
 * Effects the engine learnt in the second night pass: turning face down, exchanges (701.12), ending
 * the combat phase, a bare "choose target opponent", distributing counters and removing any number of
 * them, "doesn't untap during its controller's next untap step", "assigns no combat damage".
 */
const PASS2_EFFECT_READERS: Reader[] = [
  (s) => {
    const m = s.match(/^turn (.+?) face down$/i);
    const what = m && actor(m[1]);
    return what ? { kind: 'turn_face_down', what } : null;
  },
  (s) => {
    // "Exchange your life total with this creature's toughness" / "… with target creature's toughness".
    const m = s.match(/^exchange your life total with (.+?)(?:'s|') toughness$/i);
    const what = m && actor(m[1].replace(/^this creature$/i, 'this'));
    return what ? { kind: 'exchange_life', who: 'you', with: what } : null;
  },
  (s) => {
    const m = s.match(/^exchange life totals with (target (?:player|opponent))$/i);
    return m ? { kind: 'exchange_life', who: 'you', with: m[1].toLowerCase().replace(' ', '_') as Who } : null;
  },
  (s) => {
    const m = s.match(/^exchange control of (.+?) and (.+)$/i);
    const a = m && actor(m[1]);
    const b = m && actor(m[2]);
    return a && b ? { kind: 'exchange_control', a, b } : null;
  },
  (s) => (/^end the combat phase$/i.test(s) ? { kind: 'end_combat' } : null),
  (s) => (/^end the turn$/i.test(s) ? { kind: 'end_turn' } : null),
  (s) => {
    // 119.5: "That player's life total becomes 1", "your life total becomes 10".
    const m = s.match(/^(your|that player's|target player's|target opponent's|each opponent's|each player's) life total becomes (\w+)$/i);
    const n = m ? readNumber(m[2]) : null;
    const w = m ? ({ your: 'you', "that player's": 'that_player', "target player's": 'target_player', "target opponent's": 'target_opponent', "each opponent's": 'each_opponent', "each player's": 'each_player' } as Record<string, Who>)[m[1].toLowerCase()] : null;
    return w && typeof n === 'number' ? { kind: 'set_life', who: w, amount: n } : null;
  },
  (s) => {
    const m = s.match(/^choose (target (?:player|opponent))$/i);
    return m ? { kind: 'target', who: m[1].toLowerCase().replace(' ', '_') as Who } : null;
  },
  (s) => {
    // "Distribute two +1/+1 counters among one or two target creatures you control" (601.2d).
    const m = s.match(/^distribute (\w+) ([+-]\d+\/[+-]\d+|[a-z][a-z ]*?) counters among (?:(one or two|one, two, or three|up to \w+|any number of) )?(target .+)$/i);
    const n = m && readNumber(m[1]);
    if (!m || typeof n !== 'number') return null;
    const how = (m[3] ?? '').toLowerCase();
    const max = how === 'one or two' ? 2 : how === 'one, two, or three' ? 3 : how.startsWith('up to') ? readNumber(how.slice(6)) : n;
    const what = readObject(m[4]);
    if (!what || what.quantifier !== 'target' || typeof max !== 'number') return null;
    return { kind: 'add_counters', what: { ...what, count: Math.min(max, n), min: how.startsWith('up to') ? 0 : 1 }, counter: m[2], amount: n, distribute: true };
  },
  (s) => {
    const m = s.match(/^remove any number of counters from (.+)$/i);
    const what = m && actor(m[1]);
    return what ? { kind: 'remove_counters', what, counter: 'any', amount: 'any_number' } : null;
  },
  (s) => {
    // "That creature doesn't untap during its controller's next untap step."
    const m = s.match(/^(.+?) (?:doesn't|don't) untap during (?:its controller's|their controllers?'|your) next untap steps?$/i);
    const what = m && actor(m[1].replace(/^those creatures$/i, 'it'));
    return what ? { kind: 'rule', rule: { kind: 'cant', what, action: 'untap' }, duration: 'until_controllers_next_untap' } : null;
  },
  (s) => {
    const m = s.match(/^(.+?) assigns? no combat damage this (turn|combat)$/i);
    const what = m && actor(m[1]);
    return what && m ? { kind: 'rule', rule: { kind: 'cant', what, action: 'assign_combat_damage' }, duration: m[2].toLowerCase() === 'turn' ? 'end_of_turn' : 'this_combat' } : null;
  },
];

const EFFECT_READERS: Reader[] = [
  ...PASS2_EFFECT_READERS,
  (s): Effect | null => {
    // "draw that many cards": the number the trigger or the effect before it counted.
    const m = s.match(/^(?:(you|target player|each player|each opponent|that player) )?draws? (that many cards|half X cards, rounded (up|down))$/i);
    if (!m) return null;
    const w = m[1] ? who(m[1]) : 'you';
    return w ? { kind: 'draw', who: w, amount: m[3] ? { multiply: 'X', by: 0.5, round: m[3].toLowerCase() as 'up' | 'down' } : { ref: 'that_much' } } : null;
  },
  (s) => {
    const m = s.match(/^(?:(you|target player|each player|each opponent|that player) )?draws? (\w+) cards?$/i);
    if (!m) return null;
    const amount = readNumber(m[2]);
    const w = m[1] ? who(m[1]) : 'you';
    return amount !== null && w ? { kind: 'draw', who: w, amount } : null;
  },
  (s) => {
    const m = s.match(/^this deals (\w+) damage to (.+)$/i);
    if (!m) return null;
    const amount = readNumber(m[1]);
    if (amount === null) return null;
    if (/^any target$/i.test(m[2])) return { kind: 'damage', to: 'any_target', amount };
    const w = who(m[2]);
    if (w) return { kind: 'damage', to: w, amount };
    const o = readObject(m[2]);
    return o ? { kind: 'damage', to: o, amount } : null;
  },
  (s): Effect | null => {
    const m = s.match(new RegExp(`^(?:(${SUBJECT}) )?(gains?|loses?) (?:(\\w+) life|life equal to (its|that (?:card|creature|permanent|spell)'s) (power|toughness|mana value)|life equal to (the life lost this way|the life gained this way|the damage dealt this way|that much))$`, 'i'));
    if (!m) return null;
    // "lose 2 life" (imperative) is you; "loses 2 life" needs its subject.
    if (!m[1] && /s$/i.test(m[2])) return null;
    const REFS: Record<string, Amount> = {
      'the life lost this way': { ref: 'life_lost_this_way' },
      'the life gained this way': { ref: 'life_gained_this_way' },
      'the damage dealt this way': { ref: 'damage_dealt_this_way' },
      'that much': { ref: 'that_much' },
    };
    const amount: Amount | null = m[3] ? readNumber(m[3]) : m[6] ? REFS[m[6].toLowerCase()] : { stat: m[5].replace(' ', '_') as 'power', of: { quantifier: 'that' } };
    const w = m[1] ? who(m[1]) : 'you';
    if (amount === null || !w) return null;
    return m[2].toLowerCase().startsWith('gain') ? { kind: 'gain_life', who: w, amount } : { kind: 'lose_life', who: w, amount };
  },
  // "X unless that player pays {1}".
  (s): Effect | null => {
    const m = s.match(/^(.+) unless (that player|its controller|they) pays? ((?:\{[^}]+\})+)$/i);
    if (!m) return null;
    const inner = readEffect(m[1]);
    if (!inner) return null;
    const payer: Who = m[2].toLowerCase() === 'its controller' ? 'controller_of_target' : 'that_player';
    return { kind: 'unless_pays', who: payer, costs: [{ kind: 'mana', mana: m[3] }], effects: [inner] };
  },
  // "X for each Y": the amount becomes a count.
  (s): Effect | null => {
    const m = s.match(/^(.+?) for each (.+)$/i);
    if (!m) return null;
    const base = readEffect(m[1]);
    const per = perAmount(m[2]);
    if (!base || !per) return null;
    if (base.kind === 'add_mana') return base.amount === undefined && base.produces.length === 1 && !base.choice ? { ...base, amount: per } : null;
    if ('amount' in base && typeof base.amount === 'number') {
      return { ...base, amount: base.amount === 1 ? per : { multiply: per, by: base.amount } } as Effect;
    }
    return null;
  },
  (s): Effect | null => (/^shuffle$/i.test(s) ? { kind: 'shuffle', who: 'you' } : null),
  // "pay {2}" / "pay 2 life" as something done on resolution ("you may pay {1}. If you do, …").
  (s): Effect | null => {
    const m = s.match(/^pay (?:((?:\{[^}]+\})+)|(\w+) life)$/i);
    if (!m) return null;
    if (m[1]) return /\{X\}/i.test(m[1]) ? null : { kind: 'pay', who: 'you', costs: [{ kind: 'mana', mana: m[1] }] };
    const n = readNumber(m[2]);
    return n === null ? null : { kind: 'pay', who: 'you', costs: [{ kind: 'pay_life', amount: n }] };
  },
  // 701.28 / 701.15: "Transform this", "Regenerate this / target creature".
  (s): Effect | null => {
    const m = s.match(/^(transform|regenerate) (.+)$/i);
    const o = m && readObject(m[2]);
    return m && o ? { kind: m[1].toLowerCase() as 'transform' | 'regenerate', what: o } : null;
  },
  // "This gains \"{T}: Add {C}.\"" (Saga chapters), "target creature gains \"…\" until end of turn": a quoted ability, read like a line of its own.
  (s): Effect | null => {
    const m = s.match(/^(.+?) gains? "([^"]+)"( until end of turn)?$/i);
    if (!m || !activeCtx) return null;
    const o = readObject(m[1]);
    const abilities = o ? readLine(m[2], false, activeCtx) : [];
    if (!o || !abilities.length || JSON.stringify(abilities).includes('"unparsed"')) return null;
    return { kind: 'grant', what: o, keywords: [], abilities, duration: m[3] ? 'end_of_turn' : 'permanent' };
  },
  // Growth Spiral, Burgeoning: "[you may] put a land card from your hand onto the battlefield [tapped]".
  (s): Effect | null => {
    const m = s.match(/^(you may )?put (an? .+? card) from your hand onto the battlefield( tapped)?$/i);
    const o = m && readObject(`${m[2]} from your hand`);
    return m && o ? { kind: 'move', what: { ...o, quantifier: 'a' }, from: 'hand', to: 'battlefield', ...(m[3] ? { tapped: true } : {}), ...(m[1] ? { optional: true } : {}) } : null;
  },
  // 701.60: "suspect it", "suspect target creature".
  (s): Effect | null => {
    const m = s.match(/^suspect (.+)$/i);
    const o = m && actor(m[1]);
    return o ? { kind: 'keyword_action', name: 'suspect', what: o, rule: '701.60' } : null;
  },
  // "You get an experience counter", "each opponent gets a poison counter", "target player gets two poison counters" (122.1).
  (s): Effect | null => {
    const m = s.match(new RegExp(`^(${SUBJECT}) gets? (\\w+) (experience|poison|energy|rad) counters?$`, 'i'));
    const n = m && readNumber(m[2]);
    const w = m && who(m[1]);
    return m && n !== null && w ? { kind: 'add_counters', what: w, counter: m[3].toLowerCase(), amount: n } : null;
  },
  // "This deals damage equal to the number of creatures you control to any target."
  (s): Effect | null => {
    const m = s.match(/^(?:this|it|he|she) deals damage equal to (.+?) to (any target|each opponent|each player|target player|target opponent|target .+|each .+)$/i);
    if (!m) return null;
    const amount = equalAmount(m[1]);
    if (amount === null) return null;
    if (/^any target$/i.test(m[2])) return { kind: 'damage', to: 'any_target', amount };
    const w = who(m[2]);
    if (w) return { kind: 'damage', to: w, amount };
    const o = readObject(m[2]);
    return o ? { kind: 'damage', to: o, amount } : null;
  },
  // Kiki-Jiki style: "Create a token that's a copy of target creature you control."
  (s): Effect | null => {
    const m = s.match(/^create a token that's a copy of (.+)$/i);
    const o = m && (/^(it|that creature|that permanent)$/i.test(m[1]) ? { quantifier: 'that' as const } : readObject(m[1]));
    return o ? { kind: 'create_token', who: 'you', amount: 1, token: { name: 'copy', types: [], copyOf: o } } : null;
  },
  // "When this dies, return it to the battlefield [tapped and transformed] under its owner's control."
  (s): Effect | null => {
    const m = readingDiesSelf || readingDiesOther ? s.match(RETURN_IT) : null;
    return m ? { kind: 'return_from_graveyard', what: { quantifier: readingDiesSelf ? 'this' : 'that' }, to: 'battlefield', ...(m[1] ? { tapped: true } : {}), ...(m[2] ? { transformed: true } : {}), underControlOf: /your/i.test(m[3]) ? 'you' : 'its_owner' } : null;
  },
  // "Return that card to the battlefield under its owner's control at the beginning of the next end step" (after an exile, 603.7).
  (s): Effect | null => {
    const m = s.match(/^return (?:it|that card|that creature|that permanent|those cards|them|the exiled cards?) to the battlefield( tapped)? under (its owner's|their owners?'s?|your) control at the beginning of the next end step$/i);
    return m ? { kind: 'delayed', event: { on: 'step', step: 'end', whose: 'next' }, effects: [{ kind: 'move', what: { quantifier: 'that' }, from: 'exile', to: 'battlefield', ...(m[1] ? { tapped: true } : {}), underControlOf: /your/i.test(m[2]) ? 'you' : 'its_owner' }] } : null;
  },
  // "Return the exiled card(s) to the battlefield under its owner's control" / "to its owner's hand": the ones this permanent exiled (607.2a).
  (s): Effect | null => {
    const m = s.match(/^return the exiled cards? to (?:the battlefield under (?:its|their) owners?'s? control|(?:its|their) owners?'s? (hand)s?)$/i);
    const what: ObjectSpec = { quantifier: 'each', noun: 'card', zone: 'exile', exiledWith: 'this' };
    return m ? (m[1] ? { kind: 'move', what, from: 'exile', to: 'hand' } : { kind: 'move', what, from: 'exile', to: 'battlefield', underControlOf: 'its_owner' }) : null;
  },
  // "Exile any number of target nonland permanents you control" (then "return those cards …").
  (s): Effect | null => {
    const m = s.match(/^exile any number of target (.+)$/i);
    const o = m && readObject(`each ${m[1]}`);
    return o ? { kind: 'exile', what: { ...o, quantifier: 'any_number_target' } } : null;
  },
  // "Put target creature card from a graveyard onto the battlefield [tapped] under your control" (reanimation).
  (s): Effect | null => {
    const m = s.match(/^put (target .+? card) from (a|your|an opponent's) graveyard onto the battlefield( tapped)?( under your control)?$/i);
    const o = m && readObject(m[1]);
    if (!m || !o) return null;
    const whose = m[2].toLowerCase();
    return { kind: 'return_from_graveyard', what: { ...o, noun: 'card', zone: 'graveyard', ...(whose === 'your' ? { owner: 'you' as const } : whose === "an opponent's" ? { owner: 'opponent' as const } : {}) }, to: 'battlefield', ...(m[3] ? { tapped: true } : {}), ...(m[4] || whose !== 'your' ? { underControlOf: 'you' as const } : {}) };
  },
  // "The owner of target nonland permanent shuffles it into their library."
  (s): Effect | null => {
    const m = s.match(/^the owner of (target .+?) shuffles it into their library$/i) ?? s.match(/^(target .+?)'s owner shuffles it into their library$/i);
    const o = m && readObject(m[1]);
    return o ? { kind: 'shuffle', who: 'owner_of_target', what: o } : null;
  },
  // "It gains haste" and the like are read by the grant reader; "Exile it at the beginning of the next end step" (603.7).
  (s): Effect | null => {
    const m = s.match(/^(exile|sacrifice) (it|them|that token|those tokens|that creature|the creature|the token|those creatures) at the beginning of the next end step$/i);
    if (!m) return null;
    const what: ObjectSpec = { quantifier: 'that' };
    return { kind: 'delayed', event: { on: 'step', step: 'end', whose: 'next' }, effects: [m[1].toLowerCase() === 'exile' ? { kind: 'exile', what } : { kind: 'sacrifice', who: 'you', what }] };
  },
  ...KEYWORD_ACTION_READERS,
  (s): Effect | null => {
    const m = s.match(/^(?:you may )?play (an|two|three) additional lands? this turn$/i);
    return m ? { kind: 'extra_land', who: 'you', amount: readNumber(m[1]) as number, duration: 'end_of_turn' } : null;
  },
  // "Damage can't be prevented this turn" (615.12).
  (s): Effect | null => (/^damage can't be prevented this turn$/i.test(s) ? { kind: 'rule', rule: { kind: 'cant', action: 'have_damage_prevented' }, duration: 'end_of_turn' } : null),
  // "Lands you control enter tapped this turn" (614.1c).
  (s): Effect | null => {
    const m = s.match(/^(.+?) enter tapped this turn$/i);
    const o = m && readObject(m[1]);
    return o ? { kind: 'enter_tapped', what: { ...o, quantifier: 'each' }, duration: 'end_of_turn' } : null;
  },
  (s): Effect | null => {
    const m = s.match(/^(.+?) can't (block|be blocked) this turn$/i);
    const o = m && readObject(m[1]);
    return m && o ? { kind: 'rule', rule: { kind: 'cant', what: o, action: m[2].replace(' ', '_') as 'block' }, duration: 'end_of_turn' } : null;
  },
  (s): Effect | null => {
    const m = s.match(/^put (.+?) on (top|the bottom) of (?:your|its owner's) library$/i);
    const o = m && readObject(m[1]);
    return m && o ? { kind: 'move', what: o, to: m[2] === 'top' ? 'library_top' : 'library_bottom' } : null;
  },
  (s) => {
    const m = s.match(/^destroy (.+?)(?:\. (?:it|they) can't be regenerated)?$/i);
    const o = m && readObject(m[1]);
    return o ? { kind: 'destroy', what: o, ...(/regenerated/i.test(s) ? { noRegenerate: true } : {}) } : null;
  },
  (s) => {
    // "exile target creature an opponent controls until this leaves the battlefield" (Banisher Priest, Oblivion Ring-style).
    const u = s.match(/^exile (.+?) until (?:this|it) leaves the battlefield$/i);
    if (u) { const o = readObject(u[1]); return o ? { kind: 'exile', what: o, until: 'source_leaves' } : null; }
    const m = s.match(/^exile (.+)$/i);
    const o = m && readObject(m[1]);
    return o ? { kind: 'exile', what: o } : null;
  },
  (s) => {
    const m = s.match(/^return (.+?) to (?:its owner's|their owners'|your) hand$/i);
    // "When this dies / is put into a graveyard from the battlefield, return it to its owner's hand": from the graveyard.
    if (m && (readingDiesSelf || readingSelfToGraveyard) && /^(it|this|this card)$/i.test(m[1])) return { kind: 'return_from_graveyard', what: { quantifier: 'this' }, to: 'hand' };
    if (m && readingDiesOther && /^(it|that card|that creature)$/i.test(m[1])) return { kind: 'return_from_graveyard', what: { quantifier: 'that' }, to: 'hand' };
    const o = m && readObject(m[1]);
    if (o && o.zone === 'graveyard') return { kind: 'return_from_graveyard', what: o, to: 'hand' };
    return o ? { kind: 'bounce', what: o, to: 'hand' } : null;
  },
  (s) => {
    const m = s.match(/^return (.+?) to the battlefield(?: under your control)?$/i);
    const o = m && readObject(m[1]);
    return o && o.zone === 'graveyard' ? { kind: 'return_from_graveyard', what: o, to: 'battlefield' } : null;
  },
  // "Copy target instant or sorcery spell[ you control]" (Twincast, Reverberate).
  (s): Effect | null => {
    const m = s.match(/^copy (target .+? spell(?: you control)?|target spell)$/i);
    const o = m && readObject(m[1]);
    return o ? { kind: 'copy_spell', what: o } : null;
  },
  // "It becomes a Bear in addition to its other types" (Beorn): types (lower case) or subtypes (capitalised), for good.
  (s): Effect | null => {
    const m = s.match(/^(?:it|that creature|that permanent) becomes an? (.+?) in addition to its other (?:creature )?types$/);
    if (!m) return null;
    const words = m[1].split(/\s+/);
    const addTypes = words.filter((w) => CARD_TYPES.includes(w));
    const addSubtypes = words.filter((w) => /^[A-Z]/.test(w));
    if (addTypes.length + addSubtypes.length !== words.length) return null;
    return { kind: 'becomes', what: { quantifier: 'that' }, ...(addTypes.length ? { addTypes } : {}), ...(addSubtypes.length ? { addSubtypes } : {}), duration: 'permanent' };
  },
  // Fog: "Prevent all combat damage that would be dealt this turn."
  (s): Effect | null => (/^prevent all combat damage that would be dealt this turn$/i.test(s) ? { kind: 'prevent_damage', amount: 'all', combatOnly: true, duration: 'end_of_turn' } : null),
  // "it deals that much damage to target planeswalker that player controls" (Questing Beast).
  (s): Effect | null => {
    const m = s.match(/^(?:it|this) deals that much damage to (target .+)$/i);
    const o = m ? readObject(m[1].replace(/ that player controls$/i, '')) : null;
    return m && o ? { kind: 'damage', amount: { ref: 'that_much' }, to: { ...o, ...(/that player controls$/i.test(m[1]) ? { controller: 'that_player' as const } : {}) } } : null;
  },
  // "Look at target player's hand" (a one-time look: COUNCIL 18k), "you look at that player's hand".
  (s): Effect | null => {
    const m = s.match(/^(?:you )?look at (target player|target opponent|that player|each opponent|each player|defending player)'s hand$/i);
    const of = m ? who(m[1]) : null;
    return of ? { kind: 'look_at', who: 'you', what: 'hand', of } : null;
  },
  // 701.20a: "Target player reveals their hand", "each opponent reveals their hand", "reveal your hand".
  (s): Effect | null => {
    const m = s.replace(/^reveal your hand$/i, 'you reveal your hand').match(/^(you|target player|target opponent|that player|each opponent|each player|defending player) reveals? (?:their|his or her|your) hand$/i);
    const w = m ? who(m[1]) : null;
    return w ? { kind: 'reveal', who: w, what: 'hand' } : null;
  },
  // 500.7: "Take an extra turn after this one." / "Target player takes an extra turn after this one."
  (s): Effect | null => {
    const m = s.replace(/^take /i, 'you take ').match(/^(you|target player|target opponent) takes? an extra turn after this one$/i);
    return m ? { kind: 'extra_turn', who: m[1].toLowerCase() === 'you' ? 'you' : m[1].toLowerCase() === 'target player' ? 'target_player' : 'target_opponent' } : null;
  },
  // 119.5: "That player's life total becomes 1." / "Your life total becomes 10."
  (s): Effect | null => {
    const m = s.match(/^(your|that player's|target player's|target opponent's|each player's|each opponent's|defending player's) life total becomes (\w+)$/i);
    const n = m ? readNumber(m[2]) : null;
    const w = m ? who(m[1].toLowerCase() === 'your' ? 'you' : m[1].replace(/'s$/i, '')) : null;
    return m && w && n !== null ? { kind: 'set_life', who: w, amount: n } : null;
  },
  // 508.7: "Reselect which player or permanent target attacking creature is attacking."
  (s): Effect | null => {
    const m = s.match(/^reselect which player or permanent (.+?) is attacking$/i);
    const o = m ? readObject(m[1]) : null;
    return m && o ? { kind: 'reselect_attack_target', what: o } : null;
  },
  // "The next face-down creature spell you cast this turn costs {3} less to cast": a one-shot cost change (601.2f).
  (s): Effect | null => {
    const m = s.match(/^the next (.+? spell) you cast this turn costs ((?:\{[^}]+\})+) (less|more) to cast$/i);
    const o = m ? readObject(`a ${m[1]}`) : null;
    return m && o ? { kind: 'rule', rule: { kind: 'cost_change', what: { ...o, quantifier: 'each', noun: 'spell' }, delta: `${m[3].toLowerCase() === 'less' ? '-' : '+'}${m[2]}`, who: 'you' }, duration: 'end_of_turn', next: true } : null;
  },
  // "Counter target spell or ability that targets you or a creature you control."
  (s): Effect | null => {
    const m = s.match(/^counter (target (?:[a-z]+ )*?(?:spell or ability|spell|ability)) that targets (you or )?(an? .+|you)$/i);
    if (!m) return null;
    const what = /spell or ability$/i.test(m[1]) ? { quantifier: 'target' as const, noun: 'spell_or_ability' as const } : readObject(m[1]);
    const aimed = /^you$/i.test(m[3]) ? null : readObject(m[3]);
    if (!what || !aimed) return null;
    return { kind: 'counter_spell', what: { ...what, targets: { ...aimed, quantifier: 'a', ...(m[2] ? { orPlayer: 'you' as const } : {}) } } };
  },
  // 500.8: "There is an additional combat phase after this phase."
  (s): Effect | null => (/^(?:there is an|after this phase, there is an) additional combat phase(?: after this (?:phase|one))?$/i.test(s) ? { kind: 'extra_combat' } : null),
  // "You may choose new targets for the copy/copies": the players change targets on the stack.
  (s): Effect | null => (/^you may choose new targets for the cop(?:y|ies)$/i.test(s) ? { kind: 'change_targets', what: { quantifier: 'that' } } : null),
  (s) => {
    const m = s.match(/^counter (target .+ spell|target spell)$/i);
    if (!m) return null;
    const o = readObject(m[1]);
    return o ? { kind: 'counter_spell', what: o } : null;
  },
  (s) => {
    const m = s.match(/^(tap|untap) (.+)$/i);
    const o = m && readObject(m[2]);
    return o ? { kind: m![1].toLowerCase() as 'tap' | 'untap', what: o } : null;
  },
  (s) => {
    const m = s.match(/^(.+?) gets? ([+-]\w+)\/([+-]\w+) until end of turn$/i);
    if (!m) return null;
    const o = readObject(m[1]);
    const pw = signed(m[2]);
    const t = signed(m[3]);
    return o && pw !== null && t !== null ? { kind: 'pump', what: o, power: pw, toughness: t, duration: 'end_of_turn' } : null;
  },
  // "gain control of target creature until end of turn" (Threaten), "… for as long as you control this".
  (s): Effect | null => {
    const m = s.match(/^gain control of (.+?)(?: (until end of turn|for as long as you control this))?$/i);
    if (!m) return null;
    const o = /^(it|that creature)$/i.test(m[1]) ? { quantifier: 'that' as const } : readObject(m[1]);
    const duration = !m[2] ? 'permanent' : /end of turn/i.test(m[2]) ? 'end_of_turn' : 'while_you_control_source';
    return o ? { kind: 'gain_control', what: o, duration } : null;
  },
  // "All creatures lose all abilities until end of turn", "it loses all abilities for as long as this remains on the
  // battlefield" (613.1f; the ones affected are fixed as it resolves, 611.2c).
  (s): Effect | null => {
    const m = s.match(/^(.+?) loses? all abilities(?: and (?:has|have) base power and toughness (\d+)\/(\d+))? (until end of turn|for as long as this remains on the battlefield)$/i);
    if (!m) return null;
    const o = /^(it|that creature|that permanent)$/i.test(m[1]) ? { quantifier: 'that' as const } : readObject(m[1]);
    return o ? { kind: 'becomes', what: o, loseAbilities: true, ...(m[2] ? { power: Number(m[2]), toughness: Number(m[3]) } : {}), duration: /end of turn/i.test(m[4]) ? 'end_of_turn' : 'while_source_on_battlefield' } : null;
  },
  // "Until end of turn, target creature loses all abilities and becomes a blue Frog with base power and toughness 1/1."
  (s): Effect | null => {
    const m = s.match(/^until end of turn, (.+?) loses all abilities and becomes an? (white|blue|black|red|green|colorless)? ?(\w+) with base power and toughness (\d+)\/(\d+)$/i);
    if (!m) return null;
    const o = readObject(m[1]);
    const colors = m[2] && m[2].toLowerCase() !== 'colorless' ? [m[2].toLowerCase()] : m[2] ? [] : undefined;
    return o ? { kind: 'becomes', what: o, loseAbilities: true, addSubtypes: [m[3]], ...(colors ? { colors } : {}), power: Number(m[4]), toughness: Number(m[5]), duration: 'end_of_turn' } : null;
  },
  (s) => {
    const m = s.match(new RegExp(`^(.+?) gains? ((?:${KEYWORDS_GRANTABLE})(?:(?:, and |, | and )(?:${KEYWORDS_GRANTABLE}))*) until end of turn$`, 'i'));
    if (!m) return null;
    const o = readObject(m[1]);
    return o ? { kind: 'grant', what: o, keywords: m[2].toLowerCase().split(/, and |, | and /), duration: 'end_of_turn' } : null;
  },
  (s) => {
    const m = s.match(/^put (\w+) ([+-]1\/[+-]1|\w+) counters? on (.+)$/i);
    if (!m) return null;
    const amount = readNumber(m[1]);
    const o = readObject(m[3]);
    return amount !== null && o ? { kind: 'add_counters', what: o, counter: m[2], amount } : null;
  },
  (s) => {
    const COLOR = '(?:white|blue|black|red|green|colorless)';
    const m = s.match(new RegExp(`^(?:(its controller|you|target opponent|target player) )?creates? (\\w+) (\\d+|X)\\/(\\d+|X) ((?:${COLOR}(?:,? and |, | ))*)([A-Z][\\w ]*?) ((?:(?:artifact|enchantment|land) )*)creature tokens?(?: with ((?:${TOKEN_KEYWORDS})(?:(?:, and |, | and )(?:${TOKEN_KEYWORDS}))*))?$`, 'i'));
    if (!m) return null;
    m.shift();
    // 111.2: the player the effect names creates the token and owns it.
    const owner: Who = m[0]?.toLowerCase() === 'its controller' ? 'controller_of_target' : m[0]?.toLowerCase() === 'target opponent' ? 'target_opponent' : m[0]?.toLowerCase() === 'target player' ? 'target_player' : 'you';
    m.shift();
    m.unshift('');
    const amount = readNumber(m[1]);
    if (amount === null) return null;
    return {
      kind: 'create_token', who: owner, amount,
      token: {
        name: m[5], power: m[2], toughness: m[3],
        ...(m[4].trim() ? { colors: m[4].trim().split(/,? and |, | /).filter(Boolean) } : {}),
        // 111.4: the name is the subtypes; card types ("artifact", "land") go before "creature".
        types: [...(m[6] ? m[6].trim().toLowerCase().split(' ') : []), 'creature', ...m[5].split(' ')],
        ...(m[7] ? { keywords: m[7].toLowerCase().split(/, and |, | and /) } : {}),
      },
    };
  },
  // 111.4: "create NAME, a legendary 1/1 red Hamster creature token with trample": its own name, its subtypes apart.
  (s) => {
    const COLOR = '(?:white|blue|black|red|green|colorless)';
    const m = s.match(new RegExp(`^create ([A-Z][\\w' -]*?), an? (legendary )?(\\d+)\\/(\\d+) ((?:${COLOR}(?:,? and |, | ))*)([A-Z][\\w ]*?) ((?:(?:artifact|enchantment) )*)creature token(?: with ((?:${TOKEN_KEYWORDS})(?:(?:, and |, | and )(?:${TOKEN_KEYWORDS}))*))?$`));
    if (!m) return null;
    return {
      kind: 'create_token', who: 'you', amount: 1,
      token: {
        name: m[1], power: m[3], toughness: m[4],
        ...(m[5].trim() ? { colors: m[5].trim().split(/,? and |, | /).filter((c) => c && c !== 'colorless') } : {}),
        types: [...(m[2] ? ['legendary'] : []), ...(m[7] ? m[7].trim().toLowerCase().split(' ') : []), 'creature', ...m[6].split(' ')],
        ...(m[8] ? { keywords: m[8].toLowerCase().split(/, and |, | and /) } : {}),
      },
    };
  },
  (s) => {
    const m = s.match(/^(?:(its controller|you|target opponent|target player) )?creates? (\w+) (tapped )?(Treasure|Food|Clue|Blood|Map|Gold|Powerstone|Junk|Shard|Lander|Mutagen|Vibranium|Heartwood) tokens?$/i);
    const amount = m && readNumber(m[2]);
    if (!m || amount === null) return null;
    const owner: Who = m[1]?.toLowerCase() === 'its controller' ? 'controller_of_target' : m[1]?.toLowerCase() === 'target opponent' ? 'target_opponent' : m[1]?.toLowerCase() === 'target player' ? 'target_player' : 'you';
    const name = capitalFirst(m[4].toLowerCase());
    return { kind: 'create_token', who: owner, amount, token: { name, types: [name === 'Shard' ? 'enchantment' : 'artifact', name], ...(m[3] ? { tapped: true } : {}) } };
  },
  (s) => {
    let m = s.match(/^add ((?:\{[WUBRGC]\})+)$/i);
    if (m) return { kind: 'add_mana', produces: m[1].match(/\{[WUBRGC]\}/gi)! };
    // Filter lands: "Add {A}{A}, {A}{B}, or {B}{B}" is two mana in any combination of the two.
    m = s.match(/^add (\{[WUBRGC]\})\1, \1(\{[WUBRGC]\}), or \2\2$/i);
    if (m && m[1] !== m[2]) return { kind: 'add_mana', produces: [m[1].toUpperCase(), m[2].toUpperCase()], amount: 2, choice: 'any_combination' };
    m = s.match(/^add ((?:\{[WUBRGC]\})+(?:, (?:\{[WUBRGC]\})+)*,? or (?:\{[WUBRGC]\})+)$/i);
    if (m) return { kind: 'add_mana', produces: m[1].split(/,? or |, /), choice: 'one_of' };
    if (/^add one mana of the chosen color$/i.test(s)) return { kind: 'add_mana', produces: [], amount: 1, choice: 'chosen_color' };
    if (/^add one mana of any color that a land an opponent controls could produce$/i.test(s)) {
      return { kind: 'add_mana', produces: [], amount: 1, choice: 'opponent_lands_could_produce' };
    }
    if (/^add one mana of any type that a land you control could produce$/i.test(s)) {
      return { kind: 'add_mana', produces: [], amount: 1, choice: 'your_lands_could_produce' };
    }
    // A triggered mana ability's extra (Mirari's Wake, Zendikar Resurgent; Heartbeat of Spring's "that player adds").
    m = s.match(/^(?:(that player|its controller) adds|add) one (?:additional )?mana of any type that land produced$/i);
    if (m) return { kind: 'add_mana', produces: [], amount: 1, choice: 'that_land_produced', ...(m[1] ? { who: m[1].toLowerCase() === 'that player' ? 'that_player' : 'its_controller' } : {}) };
    m = s.match(/^(its controller|that player) adds an additional ((?:\{[WUBRGC]\})+)$/i);
    if (m) return { kind: 'add_mana', produces: m[2].match(/\{[WUBRGC]\}/gi)!, who: m[1].toLowerCase() === 'that player' ? 'that_player' : 'its_controller' };
    // "Add an amount of {G} equal to …": its power (Marwyn, Viridian Joiner), the greatest power among
    // creatures you control (Bighorner Rancher), your devotion to green (Karametra's Acolyte, 700.5).
    m = s.match(/^add an amount of (\{[WUBRGC]\}) equal to (.+)$/i);
    if (m) {
      const amount = equalAmount(m[2]);
      return amount === null ? null : { kind: 'add_mana', produces: [m[1].toUpperCase()], amount };
    }
    m = s.match(/^add (\w+) mana of any (one )?color( in your commander's color identity)?$/i);
    if (m && readNumber(m[1]) !== null) {
      // "Three mana of any one color" is three of the same colour (not three free choices).
      const n = readNumber(m[1])!;
      return { kind: 'add_mana', produces: [], amount: n, choice: m[3] ? 'commander_identity' : m[2] && typeof n === 'number' && n > 1 ? 'any_one_color' : 'any_color' };
    }
    return null;
  },
  (s): Effect | null => {
    const m = s.match(/^(?:(its controller|that player|that land's controller) may search their library|(you may )?search your library) for (.+? cards?(?: with [^,]+)?)(?:, (.+?))?,? then shuffles?( and puts? (?:that|the) card on top)?$/i);
    if (!m) return null;
    const what = searchWhat(m[3]);
    if (!what) return null;
    const searcher: Who = m[1] ? (m[1].toLowerCase() === 'that player' ? 'that_player' : m[1].toLowerCase() === 'its controller' ? 'controller_of_target' : 'its_controller') : 'you';
    const IT = '(?:it|them|that card|those cards)';
    const dest = (m[4] ?? '').toLowerCase();
    const base = { kind: 'search_library' as const, who: searcher, what, shuffle: true, ...(/^up to /i.test(m[3]) ? { upTo: true } : {}), ...(m[1] || m[2] ? { optional: true } : {}) };
    if (m[5]) return dest === '' || new RegExp(`^reveal ${IT}$`).test(dest) ? { ...base, to: 'library_top', ...(dest ? { reveal: true } : {}) } : null;
    let d: RegExpMatchArray | null;
    if ((d = dest.match(new RegExp(`^put ${IT} onto the battlefield( tapped)?$`)))) return { ...base, to: 'battlefield', ...(d[1] ? { tapped: true } : {}) };
    if (new RegExp(`^reveal ${IT}, put ${IT} into your hand$`).test(dest)) return { ...base, to: 'hand', reveal: true };
    if (new RegExp(`^put ${IT} into your hand$`).test(dest)) return { ...base, to: 'hand' };
    if (new RegExp(`^put ${IT} into your graveyard$`).test(dest)) return { ...base, to: 'graveyard' };
    // Cultivate: one onto the battlefield tapped, the other into hand.
    if (/^reveal those cards, put one onto the battlefield tapped and the other into your hand$/.test(dest) && what.count === 2) {
      return { ...base, to: 'battlefield', tapped: true, reveal: true, restTo: 'hand' };
    }
    return null;
  },
  (s) => {
    const m = s.match(/^(scry|surveil|mill) (\w+)(?: cards?)?$/i);
    const n = m && readNumber(m[2]);
    if (!m || n === null) return null;
    const k = m[1].toLowerCase();
    if (k !== 'mill' && / cards?$/i.test(s)) return null;
    return k === 'mill' ? { kind: 'mill', who: 'you', amount: n } : { kind: k as 'scry' | 'surveil', who: 'you', amount: n };
  },
  (s) => {
    const m = s.match(/^(target player|target opponent|each player|each opponent) mills (\w+) cards?$/i);
    const n = m && readNumber(m[2]);
    return m && n !== null ? { kind: 'mill', who: who(m[1])!, amount: n } : null;
  },
  // "Target player scries 2"; "each player scries 1" (701.22c: one player after another, in turn order).
  (s): Effect | null => {
    const m = s.match(/^(target player|target opponent|that player|each player|each opponent) (scries|surveils) (\w+)$/i);
    const n = m && readNumber(m[3]);
    if (!m || n === null) return null;
    const kind = /^scr/i.test(m[2]) ? 'scry' : 'surveil';
    if (/^each/i.test(m[1])) return { kind: 'for_each', of: /player/i.test(m[1]) ? 'each_player' : 'each_opponent', effects: [{ kind, who: 'that_player', amount: n }] };
    return { kind, who: who(m[1])!, amount: n };
  },
  (s): Effect | null => {
    const m = s.match(/^(?:(target player|target opponent|each player|each opponent|that player|you) )?(discards?) (?:your|their|his or her) hand$/i);
    if (!m || (!m[1] && /s$/i.test(m[2]))) return null;
    return { kind: 'discard', who: m[1] ? who(m[1])! : 'you', amount: 'hand' };
  },
  // "Each player may discard their hand and draw five cards": every player gets the choice, and only
  // those who take it do the rest (101.4: in turn order).
  (s): Effect | null => {
    const m = s.match(/^each (player|opponent) may (.+)$/i);
    if (!m) return null;
    const inner = readEffects(m[2].replace(/\btheir\b/g, 'your')).effects;
    if (!inner.length || JSON.stringify(inner).includes('"unparsed"')) return null;
    // Only effects on the player themself read this way.
    if (!inner.every((e) => 'who' in e && e.who === 'you' && ['draw', 'discard', 'gain_life', 'lose_life', 'mill', 'scry', 'surveil'].includes(e.kind))) return null;
    const effects = inner.map((e) => ({ ...e, who: 'that_player' }) as Effect);
    return { kind: 'for_each', of: m[1].toLowerCase() === 'player' ? 'each_player' : 'each_opponent', effects: [{ kind: 'may', who: 'that_player', effects }] };
  },
  (s) => {
    const m = s.match(/^(?:(target player|target opponent|each player|each opponent|that player|you) )?(discards?) (\w+) cards?( at random)?$/i);
    const n = m && readNumber(m[3]);
    if (!m || n === null || (!m[1] && /s$/i.test(m[2]))) return null;
    return { kind: 'discard', who: m[1] ? who(m[1])! : 'you', amount: n, ...(m[4] ? { random: true } : {}) };
  },
  (s) => {
    const m = s.match(/^(target player|target opponent|each player|each opponent) sacrifices (an? .+?)(?: of their choice)?$/i);
    const o = m && readObject(m[2]);
    return m && o ? { kind: 'sacrifice', who: who(m[1])!, what: o } : null;
  },
  // Imperative: "sacrifice this" (Ball Lightning), "sacrifice a creature".
  (s) => {
    const m = s.match(/^sacrifice (this|it|an? .+|another .+)$/i);
    if (m) {
      const o = /^this$/i.test(m[1]) ? { quantifier: 'this' as const } : readObject(m[1]);
      return o ? { kind: 'sacrifice', who: 'you', what: o } : null;
    }
    // "Sacrifice any number of other creatures."
    const n = s.match(/^sacrifice any number of (other )?(.+)$/i);
    const o = n && readObject(`each ${n[2]}`);
    return n && o ? { kind: 'sacrifice', who: 'you', what: { ...o, quantifier: 'any_number', ...(n[1] ? { notThis: true } : {}) } } : null;
  },
];

function signed(s: string): Amount | null {
  const m = s.match(/^([+-])(\w+)$/);
  if (!m) return null;
  const n = readNumber(m[2]);
  if (n === null) return null;
  if (typeof n === 'number') return m[1] === '-' ? -n : n;
  // "-X/-X": minus the amount X stands for.
  return m[1] === '-' ? { multiply: n, by: -1 } : n;
}

const SUBJECT = "you|each opponent|target player|target opponent|each player|its controller|that player|its owner|that creature's controller|that permanent's controller";

/** "creature you control" / "burden counter on this" after "for each". */
function perAmount(phrase: string): Amount | null {
  const c = phrase.match(/^(?:([+-]1\/[+-]1|\w+) )?counter on (?:this|it)$/i);
  if (c) return { counters: (c[1] ?? 'any').toLowerCase(), on: { quantifier: 'this' } };
  const loc = phrase.replace(/ on the battlefield$/i, '');
  const o = readObject(`each ${loc}`);
  return o ? { countOf: o } : null;
}

/** "the number of creatures you control", "the number of Elves you control", "the greatest power among creatures you control". */
function xAmount(phrase: string): Amount | null {
  const p = phrase.trim().replace(/\.$/, '');
  // Read as "each …", so a plural creature type at the start ("Elves you control") reads as a type.
  let m: RegExpMatchArray | null;
  if (/^the amount of life you(?:'ve)? gained this turn$/i.test(p)) return { ref: 'life_gained_this_turn' };
  if (/^your life total$/i.test(p)) return { ref: 'life_total', of: 'you' };
  if (/^the number of cards in your hand$/i.test(p)) return { ref: 'cards_in_hand', of: 'you' };
  if (/^the number of opponents you have$/i.test(p)) return { countPlayers: 'opponents' };
  if (/^the number of tokens you(?:'ve)? created this turn$/i.test(p)) return { thisTurn: { on: 'token_created', who: 'you' } };
  if (/^the number of cards you(?:'ve)? drawn this turn$/i.test(p)) return { thisTurn: { on: 'draws', who: 'you' } };
  if (/^the number of cards you(?:'ve)? discarded this turn$/i.test(p)) return { thisTurn: { on: 'discards', who: 'you' } };
  // "its power": whose depends on what the sentence named last (see `resolveIt`).
  if ((m = p.match(/^(this's|its) (power|toughness|mana value)$/i))) return { stat: m[2].toLowerCase().replace(' ', '_') as 'power', of: /^its$/i.test(m[1]) ? itSpec() : { quantifier: 'this' } };
  if ((m = p.match(/^that (?:creature|card|spell|permanent)'s (power|toughness|mana value)$/i))) return { stat: m[1].toLowerCase().replace(' ', '_') as 'power', of: { quantifier: 'that' } };
  if ((m = p.match(/^your devotion to (white|blue|black|red|green)(?: and (white|blue|black|red|green))?$/i))) return { devotion: [m[1].toLowerCase(), ...(m[2] ? [m[2].toLowerCase()] : [])] };
  if ((m = p.match(/^the number of ([+-]1\/[+-]1|\w+) counters on (?:this|it)$/i))) return { counters: m[1].toLowerCase(), on: { quantifier: 'this' } };
  // Counters a player has (122.1): "the number of experience counters you have".
  if ((m = p.match(/^the number of (experience|energy|poison|rad) counters you have$/i))) return { counters: m[1].toLowerCase(), on: 'you' };
  // 903.4: "the number of colors in your commanders' color identity".
  if (/^the number of colors in your commanders?'s? color identity$/i.test(p)) return { ref: 'commander_identity_colors' };
  m = p.match(/^the number of (.+)$/i);
  if (m) {
    const o = readObject(`each ${m[1]}`);
    return o ? { countOf: { ...o, quantifier: 'each' } } : null;
  }
  m = p.match(/^the (greatest|total) (power|toughness|mana value) among (.+)$/i);
  if (m) {
    const o = readObject(`each ${m[3]}`);
    return o ? { aggregate: m[1].toLowerCase() as 'greatest' | 'total', stat: m[2].toLowerCase().replace(' ', '_') as 'power' | 'toughness' | 'mana_value', among: { ...o, quantifier: 'each' } } : null;
  }
  return null;
}

/** "this's power", "its toughness", "your devotion to green", or an `xAmount` phrase: the amount an "equal to" names. */
function equalAmount(phrase: string): Amount | null {
  const p = phrase.trim().replace(/\.$/, '');
  let m = p.match(/^(?:this's|its) (power|toughness)$/i);
  if (m) return { stat: m[1].toLowerCase() as 'power' | 'toughness', of: { quantifier: 'this' } };
  m = p.match(/^your devotion to (white|blue|black|red|green)(?: and (white|blue|black|red|green))?$/i);
  if (m) return { devotion: [m[1].toLowerCase(), ...(m[2] ? [m[2].toLowerCase()] : [])] };
  return xAmount(p);
}

/** The effects with the amount X ("+X/+X", "X damage") put in. */
function withX(effects: Effect[], x: Amount): Effect[] {
  const put = (v: unknown): unknown => {
    if (v === 'X') return x;
    if (Array.isArray(v)) return v.map(put);
    if (v && typeof v === 'object') {
      const copy = Object.fromEntries(Object.entries(v).map(([k, w]) => [k, put(w)]));
      if (IT_REFS.has(v)) IT_REFS.add(copy);
      return copy;
    }
    return v;
  };
  return effects.map((e) => put(e) as Effect);
}

/** What a tutor looks for: "a basic land card", "up to two basic land cards", "a Plains, Island, Swamp, or Mountain card". */
function searchWhat(phrase: string): ObjectSpec | null {
  const m = phrase.match(/^(?:up to (\w+) |(an?) )(.*?) ?cards?(?: with (.+))?$/i);
  if (!m) return null;
  const count = m[1] ? readNumber(m[1]) : 1;
  if (typeof count !== 'number') return null;
  const spec: ObjectSpec = { quantifier: 'a', count, noun: 'card', zone: 'library', controller: 'you' };
  let kind = m[3].trim();
  if (/^basic /i.test(kind)) {
    spec.supertypes = ['basic'];
    kind = kind.slice(6);
  }
  if (kind) {
    const o = readObject(`a ${kind} card`);
    if (!o) return null;
    for (const k of ['types', 'anyTypes', 'subtypes', 'colors', 'notTypes'] as const) if (o[k]) (spec as unknown as Record<string, unknown>)[k] = o[k];
    if (spec.subtypes && !spec.types && !spec.anyTypes && spec.subtypes.every((t) => ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'].includes(t))) spec.types = ['land'];
  }
  if (m[4]) {
    const st = m[4].match(/^(power|toughness|mana value) (\d+|X)(?: or (greater|less))?$/i);
    if (!st) return null;
    spec.stat = { stat: st[1].toLowerCase().replace(' ', '_') as 'power', op: st[3] === 'greater' ? '>=' : st[3] === 'less' ? '<=' : '==', value: /^x$/i.test(st[2]) ? 'X' : Number(st[2]) };
  }
  return spec;
}

function capitalFirst(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** One sentence → one effect, or null. */
export function readEffect(sentence: string): Effect | null {
  const s = sentence.trim().replace(/\.$/, '');
  for (const r of EFFECT_READERS) {
    // Token names are capitalised in card text, so try the sentence as written, then lower-cased first word.
    const e = r(s) ?? r(capitalFirst(s) === s ? s.charAt(0).toLowerCase() + s.slice(1) : s);
    if (e) return e;
  }
  return null;
}

/**
 * Effect text, possibly several sentences ("Draw two cards. Then discard a card."),
 * "and"/"then" joins, and a leading "you may".
 */
/**
 * "Look at / Reveal the top N cards of your library. [You may] put <some> [from among them | of them]
 * into your hand / onto the battlefield [tapped] [and] the rest on the bottom in any (random) order /
 * into your graveyard / back in any order." (Impulse, Collected Company, Commune with the Gods.)
 */
function readDig(text: string): Effect | null {
  const t = text.trim().replace(/\.$/, '');
  const m = t.match(/^(look at|reveal) the top (\w+) cards of your library(?:\. |, then )(.+)$/i);
  if (!m) return null;
  const n = readNumber(m[2]);
  if (n === null) return null;
  let rest = m[3];
  let take: Extract<Effect, { kind: 'dig' }>['take'];
  const revealTake = rest.match(/^You may reveal (an? .+? card) from among them and put it into your hand(?:,? and | ?\. ?|$)(.*)$/i);
  const tk = revealTake ? [revealTake[0], 'you may put', revealTake[1], 'into your hand', revealTake[2]] : rest.match(/^(you may put|put) (.+?) (?:from among them |of them )?(into your hand|onto the battlefield(?: tapped)?)(?:,? and | ?\. ?|$)(.*)$/i);
  if (tk) {
    let phrase = tk[2].replace(/ (?:from among them|of them)$/i, '');
    let upTo: number | 'any' = 1;
    const u = phrase.match(/^up to (\w+) (.+)$/i);
    if (u) { const k = readNumber(u[1]); if (k === null || typeof k !== 'number') return null; upTo = k; phrase = `a ${u[2]}`; }
    else if (/^any number of /i.test(phrase)) { upTo = 'any'; phrase = `a ${phrase.replace(/^any number of /i, '')}`; }
    else if (/^(one|a|an)$/i.test(phrase)) phrase = '';
    else if (/^(one|a|an) /i.test(phrase)) phrase = `a ${phrase.replace(/^(one|a|an) /i, '')}`;
    // Plurals after "up to two": "creature cards" -> "creature card".
    phrase = phrase.replace(/\bcards\b/i, 'card').replace(/\bcreatures\b/i, 'creature');
    const what = phrase ? readObject(phrase) : null;
    if (phrase && !what) return null;
    const to = /hand/i.test(tk[3]) ? 'hand' : 'battlefield';
    take = { upTo, to, ...(revealTake ? { reveal: true } : {}), ...(what ? { what: { ...what, quantifier: 'a', count: undefined } } : {}), ...(/^you may/i.test(tk[1]) ? { optional: true } : {}), ...(/tapped/i.test(tk[3]) ? { tapped: true } : {}) };
    rest = tk[4].trim();
  }
  rest = rest.replace(/^(?:put )?the rest /i, '').replace(/\.$/, '');
  const restKind = /^on the bottom of your library in any order$/i.test(rest) ? 'bottom_any_order'
    : /^on the bottom of your library in a random order$/i.test(rest) ? 'bottom_random'
    : /^into your graveyard$/i.test(rest) ? 'graveyard'
    : /^back (?:on top )?in any order$/i.test(rest) || /^put them back in any order$/i.test(rest) ? 'top_any_order'
    : rest === '' && !take ? null : null;
  if (!restKind) return null;
  return { kind: 'dig', who: 'you', amount: n, ...(/^reveal/i.test(m[1]) ? { reveal: true } : {}), ...(take ? { take } : {}), rest: restKind };
}

/** "You may A. If you do, B." as one `may` effect, when every part is read. */
function mayIfDo(a: string, b: string, c?: string): Effect | null {
  const whole = (x: Effect[]) => x.length > 0 && !JSON.stringify(x).includes('"unparsed"');
  const effects = readEffects(a).effects;
  let ifDo = readEffects(b).effects;
  const ifNot = c ? readEffects(c).effects : null;
  if (!whole(effects) || !whole(ifDo) || (ifNot && !whole(ifNot))) return null;
  // "Sacrifice any number of creatures. If you do, draw that many cards": the number just sacrificed / discarded.
  const counted = effects[0].kind === 'sacrifice' ? 'sacrificed_this_way' : effects[0].kind === 'discard' ? 'cards_discarded_this_way' : null;
  if (JSON.stringify(ifDo).includes('"that_much"')) {
    if (!counted) return null;
    ifDo = JSON.parse(JSON.stringify(ifDo).split('"that_much"').join(`"${counted}"`)) as Effect[];
  }
  return { kind: 'may', who: 'you', effects, ifDo, ...(ifNot ? { ifNot } : {}) };
}

/** "Target creature gets +2/+2 and gains trample until end of turn": a pump, then the same object gains. */
function readPumpAndGrant(clause: string): Effect[] | null {
  // "Target creature gains protection from [colorless or from] the color of your choice until end of turn" (702.16):
  // the target as it goes on the stack, the colour as it resolves.
  const pr = clause.match(/^(.+?) gains? protection from (colorless or from )?the color of your choice until end of turn$/i);
  const prWhat = pr ? readObject(pr[1]) : null;
  if (pr && prWhat) {
    const chosen: Effect[] = [{ kind: 'choose', who: 'you', choice: 'color' }, { kind: 'grant', what: prWhat, keywords: ['protection from the chosen color'], duration: 'end_of_turn' }];
    return pr[2] ? [{ kind: 'choose_one', who: 'you', options: [[{ kind: 'grant', what: prWhat, keywords: ['protection from colorless'], duration: 'end_of_turn' }], chosen] }] : chosen;
  }
  const pg =clause.match(new RegExp(`^(.+?) gets? ([+-]\\w+)/([+-]\\w+) and gains? ((?:${KEYWORDS_GRANTABLE})(?:(?:, and |, | and )(?:${KEYWORDS_GRANTABLE}))*) until end of turn$`, 'i'));
  if (!pg) return null;
  const o = readObject(pg[1]);
  const pw = signed(pg[2]), tg = signed(pg[3]);
  if (!o || pw === null || tg === null) return null;
  const same: ObjectSpec = o.quantifier === 'target' || o.quantifier === 'this' ? (o.quantifier === 'this' ? o : { quantifier: 'that' }) : o;
  return [{ kind: 'pump', what: o, power: pw, toughness: tg, duration: 'end_of_turn' }, { kind: 'grant', what: same, keywords: pg[4].toLowerCase().split(/, and |, | and /), duration: 'end_of_turn' }];
}

/** The card's words each effect was read from, for putting an effect back into words. */
const RAW = new WeakMap<Effect, string>();

/**
 * "That many" needs a number to point at. `ok`: the trigger itself counted something (damage dealt,
 * life gained, "one or more …"). Elsewhere, and after an effect that counts something of its own,
 * the effect goes back into the card's words.
 */
function guardThatMuch(effects: Effect[], ok: boolean): Effect[] {
  let blocked = !ok;
  return effects.map((e) => {
    // (A "when you … this way" trigger that carries its own number has what "that many" points at.)
    const uses = JSON.stringify(e).includes('"that_much"') && !(e.kind === 'reflexive' && e.amount !== undefined);
    const out: Effect = uses && blocked && RAW.has(e) ? { kind: 'unparsed', text: RAW.get(e)! } : e;
    if (['unparsed', 'discard', 'sacrifice', 'mill', 'destroy', 'exile', 'may'].includes(out.kind)) blocked = true;
    return out;
  });
}

/**
 * 608.2d: "You may [do something]." as the whole instruction of a spell or an activated ability is the
 * player's choice as it resolves: the effects are wrapped in a "may", so the player is asked. (A trigger
 * keeps `optional` on the ability.) Several sentences are left as read: which ones the "may" covers isn't known here.
 */
function readEffectsAsking(text: string): Effect[] {
  const r = readEffects(text);
  if (!r.optional || !r.effects.length || /\.\s+\S/.test(text.trim()) || r.effects.some((e) => e.kind === 'unparsed' || e.kind === 'may')) return r.effects;
  return [{ kind: 'may', who: 'you', effects: r.effects }];
}

export function readEffects(text: string): { effects: Effect[]; optional: boolean } {
  const dig = readDig(text);
  if (dig) return { effects: [dig], optional: false };
  let t = text.trim();
  let optional = false;
  // Impulse draw: "Exile the top two cards of your library. Until the end of your next turn, you may play those cards."
  const imp = t.replace(/\.$/, '').match(/^exile the top (card|(\w+) cards) of your library\. (?:(Until the end of your next turn|Until end of turn), you may play (?:that card|those cards|it|them)|You may play (?:that card|those cards|it|them) (this turn|until the end of your next turn|until end of turn))$/i);
  if (imp) {
    const n = imp[2] ? readNumber(imp[2]) : 1;
    const until = /next turn/i.test(imp[3] ?? imp[4]) ? 'until_end_of_your_next_turn' as const : 'end_of_turn' as const;
    if (n !== null) return { effects: [{ kind: 'impulse', who: 'you', from: 'you', amount: n, mode: 'play', until }], optional: false };
  }
  // "You may A. If you do, B. [If you don't, C.]": B happens only if A was done (608.2c).
  const mid = t.replace(/\.$/, '').match(/^you may ([^.]+)\. If you do, ([^.]+)(?:\. If you don't, ([^.]+))?$/i);
  if (mid) {
    const may = mayIfDo(mid[1], mid[2], mid[3]);
    if (may) return { effects: [may], optional: false };
  }
  // ("You may play an additional land this turn" is a permission for later, nothing decided as it resolves: 305.2.)
  if (/^you may /i.test(t) && !/^you may play (?:an|two|three) additional lands? this turn\.?$/i.test(t)) {
    optional = true;
    t = t.replace(/^you may /i, '');
  }
  // "…, where X is the number of creatures you control" (Craterhoof Behemoth): X is counted once, as it
  // resolves (608.2h), and stays for the turn: read the rest, then put the count in for X.
  if (/\bwhere X is\b/i.test(t)) {
    const wx = t.replace(/\.$/, '').match(/^([\s\S]*?),? where X is ([^.]+)(?:\. ([\s\S]+))?$/i);
    const xIs = wx ? xAmount(wx[2]) : null;
    if (wx && xIs) {
      // "Put X counters on target creature, where X is its power": "its" is the target just named.
      const of = (xIs as { of?: ObjectSpec }).of;
      if (of && typeof of === 'object' && IT_REFS.has(of) && /\btarget\b/i.test(wx[1])) { IT_REFS.delete(of); of.quantifier = 'that'; }
      const body = wx[3] ? `${wx[1]}. ${wx[3]}` : wx[1];
      const inner = readEffects(optional ? `you may ${body}` : body);
      if (!JSON.stringify(inner.effects).includes('"unparsed"')) return { ...inner, effects: withX(inner.effects, xIs) };
    }
    // X's meaning wasn't understood: every sentence that uses X stays in the card's words (an X with no
    // value would be a wrong reading); the sentences without X are read as usual.
    const effects = (optional ? `You may ${t}` : t).split(/(?<=\.)\s+/).flatMap((sentence): Effect[] =>
      /\bX\b/.test(sentence) ? [{ kind: 'unparsed', text: sentence.trim() }] : readEffects(sentence).effects);
    return { effects, optional: false };
  }
  // Said another way, read the usual way, when that reads whole (else the card's own words stay):
  // "Until end of turn, creatures you control get +1/+1 and gain trample and infect" (Triumph of the
  // Hordes) has its duration at the end; "gain trample and get +X/+X" is "get +X/+X and gain trample".
  const reworded = t
    .replace(/^Until end of turn, (.+?)\.?$/i, '$1 until end of turn')
    .replace(new RegExp(`^(.+?) gains? ((?:${KEYWORDS_GRANTABLE})(?:(?:, and |, | and )(?:${KEYWORDS_GRANTABLE}))*) and gets? ([+-]\\w+/[+-]\\w+)( until end of turn)?(\\.?)$`, 'i'), '$1 get $3 and gain $2$4$5');
  if (reworded !== t) {
    const r = readEffects(optional ? `you may ${reworded}` : reworded);
    if (r.effects.length && !r.effects.some((e) => e.kind === 'unparsed')) return r;
  }
  const whole = readEffect(t);
  if (whole) { RAW.set(whole, optional ? `You may ${t}` : t); return { effects: [whole], optional }; }
  // "Choose any number of target creatures. Double the number of +1/+1 counters on each of them." (Solidarity of Heroes)
  const dbl = t.replace(/\.$/, '').match(/^Choose any number of target (.+?)\. Double the number of (\S+) counters on each of them$/i);
  if (dbl) {
    const o = readObject(`target ${dbl[1]}`);
    if (o) return { effects: [{ kind: 'double', what: 'counters', counter: dbl[2], of: { ...o, quantifier: 'any_number_target' } }], optional };
  }
  const both = readPumpAndGrant(t.replace(/\.$/, ''));
  if (both) return { effects: both, optional };
  const effects: Effect[] = [];
  const add = (e: Effect, raw: string) => { RAW.set(e, raw.trim()); effects.push(e); };
  const words = (raw: string): Effect => ({ kind: 'unparsed', text: raw.trim() });
  /** A clause left in the card's words. "… instead." rewrites the instruction before it, so that one can't stand as read either. */
  const addWords = (raw: string, newSentence: boolean) => {
    const last = effects[effects.length - 1];
    // "Add {U}. If you played a land this turn, add {B} instead.": one or the other.
    const alt = newSentence && last && last.kind !== 'unparsed' ? raw.trim().replace(/\.$/, '').match(/^If ([^,]+), (.+) instead$/i) : null;
    if (alt) {
      const c = readCondition(alt[1]);
      const then = readEffects(alt[2]).effects;
      if (typeof c !== 'string' && then.length && !JSON.stringify(then).includes('"unparsed"') && !JSON.stringify([last, then]).includes('target')) {
        const e: Effect = { kind: 'if', condition: c, then, else: [last] };
        RAW.set(e, `${RAW.get(last) ?? ''}. ${raw.trim()}`);
        effects[effects.length - 1] = e;
        return;
      }
    }
    if (newSentence && /\binstead\.?$/i.test(raw.trim()) && !/\bwould\b/i.test(raw) && last && last.kind !== 'unparsed' && RAW.has(last)) effects[effects.length - 1] = words(RAW.get(last)!);
    add(words(raw), raw);
  };
  const AND = / and (?=(?:you |each |target |its controller |that player |draws? |creates? |put |exile |destroy |return |scry |gains? |loses? |tap |untap |add |discards? |mills? |sacrifices? |shuffles?\b))/i;
  const sentences = t.split(/\.\s+(?:Then,? )?/);
  /** Where each instruction (a sentence, or a "… , then …" part) starts in `effects`. */
  const starts: number[] = [];
  for (let si = 0; si < sentences.length; si++) {
    const sentence = sentences[si];
    if (!sentence.trim()) continue;
    // "… You may A. If you do, B." in the middle of an ability.
    const next = sentences[si + 1]?.replace(/\.$/, '').match(/^If you do, (.+)$/i);
    const mayA = sentence.match(/^you may (.+)$/i);
    if (next && (mayA || (si === 0 && optional))) {
      const may = mayIfDo(mayA ? mayA[1] : sentence, next[1]);
      if (may) { add(may, `${mayA ? '' : 'You may '}${sentence}. ${sentences[si + 1]}`); if (!mayA) optional = false; si++; continue; }
    }
    let subject: string | null = null;
    // A sentence the reader knows whole (tutors end in ", then shuffle") is not split further.
    const clauses = readEffect(sentence) ? [sentence] : sentence.split(/, then /i);
    for (const [ci, rawClause] of clauses.entries()) {
      const clause = rawClause.trim().replace(/\.$/, '');
      if (!clause) continue;
      starts.push(effects.length);
      const last = effects[effects.length - 1];
      // "Destroy … . It can't be regenerated." belongs to the destroy before it.
      if (/^(?:it|they) can't be regenerated$/i.test(clause) && last?.kind === 'destroy') {
        last.noRegenerate = true;
        continue;
      }
      // "If that creature would die this turn, exile it instead" belongs to the damage before it (614.6).
      if (/^if (?:that creature|it|a (?:creature|permanent) dealt damage this way) would die this turn, exile it instead$/i.test(clause) && last?.kind === 'damage') {
        last.exileIfWouldDie = true;
        continue;
      }
      // Flicker: "Exile X, then return it to the battlefield [transformed] under its owner's control."
      const ret = clause.match(RETURN_IT);
      if (ret && last?.kind === 'exile' && !last.until) {
        add({ kind: 'move', what: { quantifier: 'that' }, from: 'exile', to: 'battlefield', ...(ret[1] ? { tapped: true } : {}), ...(ret[2] ? { transformed: true } : {}), underControlOf: /your/i.test(ret[3]) ? 'you' : 'its_owner' }, rawClause);
        continue;
      }
      // "Create a token … . It gains haste." / "Return … to the battlefield. It gains haste.": for good, on what was just made or returned.
      const gains = clause.match(new RegExp(`^(?:it|they|that token|those tokens|that creature) gains? ((?:${KEYWORDS_GRANTABLE})(?:(?:, and |, | and )(?:${KEYWORDS_GRANTABLE}))*)$`, 'i'));
      if (gains && ci === 0 && (last?.kind === 'create_token' || last?.kind === 'return_from_graveyard' || (last?.kind === 'move' && last.to === 'battlefield'))) {
        add({ kind: 'grant', what: { quantifier: 'that' }, keywords: gains[1].toLowerCase().split(/, and |, | and /), duration: 'permanent' }, rawClause);
        continue;
      }
      // "If it would leave the battlefield, exile it instead of putting it anywhere else" (614.1a).
      if (/^if (?:it|that creature|that permanent) would leave the battlefield, exile it instead of putting it anywhere else$/i.test(clause) && effects.length) {
        add({ kind: 'exile_if_dies', what: { quantifier: 'that' }, duration: 'permanent', leaves: true }, rawClause);
        continue;
      }
      // "If it / a permanent dealt damage this way would die this turn, exile it instead" (614.1a).
      if (/^if (?:it|that creature|that permanent|a (?:creature|permanent) dealt damage this way|a creature dealt damage this way) would die this turn, exile it instead$/i.test(clause) && effects.length) {
        add({ kind: 'exile_if_dies', what: { quantifier: 'that' }, duration: 'end_of_turn' }, rawClause);
        continue;
      }
      // "When you do, …": a reflexive trigger with its own targets (603.12).
      const reflex = clause.match(/^When you do, (.+)$/i);
      if (reflex && effects.length) {
        const inner = readEffects(reflex[1]).effects;
        if (inner.length && !JSON.stringify(inner).includes('"unparsed"')) { add({ kind: 'reflexive', effects: inner }, rawClause); continue; }
      }
      // "When you discard one or more nonland cards this way, tap up to that many target creatures and put a stun
      // counter on each of them": a reflexive trigger that carries the number (603.12).
      const reflexN = clause.match(/^When you discard one or more ((?:[a-z]+ )?)cards this way, (.+)$/i);
      if (reflexN && effects.length) {
        const of = readObject(`a ${reflexN[1]}card`);
        const many = /\bup to that many target\b/i.test(reflexN[2]);
        const inner = readEffects(reflexN[2].replace(/\bup to that many target (\w+?)s\b/i, 'up to one target $1').replace(/ on each of them\b/i, ' on it')).effects;
        if (many) for (const x of inner) { const w = (x as { what?: ObjectSpec }).what; if (w && w.quantifier === 'up_to_target') { delete w.count; w.countAmount = { ref: 'that_much' }; } }
        if (of && inner.length && !JSON.stringify(inner).includes('"unparsed"')) { add({ kind: 'reflexive', effects: inner, amount: { ref: 'cards_discarded_this_way', of: { ...of, quantifier: 'a' } } }, rawClause); continue; }
      }
      // "(Then) if you control three or more Bears, draw two cards": a condition checked as it resolves
      // (608.2c). One instruction: read whole, or left whole in the card's words.
      const cond = clause.match(/^(?:then )?if (.+?), (.+)$/i);
      if (cond) {
        const c = readCondition(cond[1]);
        const then = readEffects(cond[2]).effects;
        if (typeof c !== 'string' && then.length && !JSON.stringify(then).includes('"unparsed"')) add({ kind: 'if', condition: c, then }, rawClause);
        else addWords(rawClause, ci === 0);
        continue;
      }
      // "This mana can't be spent to cast a nonartifact spell" (Powerstone, 111.10h) / "… spells from your hand".
      const noSpend = clause.match(/^This mana can't be spent to cast (?:an? non(artifact|creature|land) spells?|non(artifact|creature|land) spells|spells from your (hand))$/i);
      if (noSpend && last?.kind === 'add_mana') {
        const t = (noSpend[1] ?? noSpend[2])?.toLowerCase();
        last.notSpendOn = [{ quantifier: 'a', noun: 'spell', ...(t ? { notTypes: [t] } : { castFrom: ['hand'] }) }];
        continue;
      }
      const spend = clause.match(/^Spend this mana only to (.+?)(?:, and (that spell can't be countered))?$/i);
      if (spend && last?.kind === 'add_mana') {
        // "… only to cast creature spells / Dragon spells / legendary spells": a filter the engine can check;
        // anything else stays in words (the player is asked when the mana is spent).
        const kind = spend[1].match(/^cast (?:an? )?(creature|artifact|legendary|instant and sorcery|[A-Z][a-z]+) spells?$/);
        if (kind) {
          const w = kind[1];
          last.spendOn = [{ quantifier: 'a', noun: 'spell', ...(w === 'legendary' ? { supertypes: ['legendary'] } : w === 'instant and sorcery' ? { types: ['instant', 'sorcery'] } : /^[a-z]/.test(w) ? { types: [w] } : { subtypes: [w] }) }];
          if (spend[2]) last.grantsSpell = { cantBeCountered: true };
          continue;
        }
        // "… only to turn permanents face up" (702.37e's special action).
        if (/^turn (?:permanents|creatures) face up$/i.test(spend[1]) && !spend[2]) { last.spendOnFaceUp = true; continue; }
        last.spendOnly = spend[1];
        if (spend[2]) last.rider = spend[2];
        continue;
      }
      const both = readPumpAndGrant(clause);
      if (both) { both.forEach((e) => add(e, rawClause)); continue; }
      // "X and Y" is one instruction: every part is read, or the clause stays whole in the card's words
      // (half of "deals 3 damage to target opponent and each creature they control" would be a wrong reading).
      const parts = readEffect(clause) ? [clause] : clause.split(AND);
      const read: Effect[] = [];
      for (const rawPart of parts) {
        let part = rawPart.trim();
        // "Target player draws two cards and loses 2 life": the second verb keeps the first subject.
        if (subject && /^(?:loses|draws|discards|gains|sacrifices|mills|creates|shuffles)\b/i.test(part)) part = `${subject} ${part}`;
        const sm = part.match(new RegExp(`^(${SUBJECT})\\b`, 'i'));
        if (sm) subject = sm[1];
        const e = readEffect(part);
        if (!e) { read.length = 0; break; }
        read.push(e);
      }
      if (read.length) { read.forEach((e) => add(e, rawClause)); continue; }
      addWords(rawClause, ci === 0);
    }
  }
  // "Create a Soldier. Then create a Treasure.": two instructions, two events (603.2c). "Create an X and a Y" is one.
  for (const at of new Set(starts)) { const e = effects[at]; if (e?.kind === 'create_token' && effects.slice(0, at).some((x) => x.kind === 'create_token')) e.newEvent = true; }
  return { effects: copiesAimed(effects), optional };
}

/** 707.10c: "copy that spell. You may choose new targets for the copy" is one instruction: the new targets are the copy's, never the original's. */
function copiesAimed(effects: Effect[]): Effect[] {
  return effects.filter((e, i) => {
    const was = effects[i - 1];
    if (e.kind !== 'change_targets' || e.what.quantifier !== 'that' || e.to || was?.kind !== 'copy_spell') return true;
    was.newTargets = true;
    return false;
  });
}

// ─── Triggers, costs, statics ─────────────────────────────────────────────────

function readTrigger(head: string): TriggerEvent | null {
  const h = head.trim();
  let m: RegExpMatchArray | null;
  // "Whenever X enters or attacks": both events, same object.
  if ((m = h.match(/^(When|Whenever) (.+?) enters or attacks$/))) {
    const a = readTrigger(`${m[1]} ${m[2]} enters`);
    const b = readTrigger(`Whenever ${m[2]} attacks`);
    return a && b ? { on: 'any_of', events: [a, b] } : null;
  }
  // Rooms (709.5h): the door this line is printed on gets unlocked (the catalog says which door).
  if (/^When you unlock this door$/i.test(h)) return { on: 'unlocked', what: { quantifier: 'this' } };
  // 709.5i: "whenever you fully unlock a Room": a Room you control gets its second unlocked designation.
  if (/^When(?:ever)? you fully unlock a Room$/i.test(h)) return { on: 'unlocked', what: { quantifier: 'a', subtypes: ['Room'], controller: 'you' }, fully: true };
  // "Whenever A and whenever B": one ability, either event (603.2).
  if ((m = h.match(/^(When(?:ever)? .+?) and (when(?:ever)? .+)$/))) {
    const a = readTrigger(m[1]);
    const b = readTrigger(m[2][0].toUpperCase() + m[2].slice(1));
    return a && b ? { on: 'any_of', events: [a, b] } : null;
  }
  // 708.8: "When this is turned face up", "Whenever a permanent you control is turned face up".
  if ((m = h.match(/^When(?:ever)? (.+?) is turned face up$/))) {
    const o = readObject(m[1]);
    return o ? { on: 'turned_face_up', what: o } : null;
  }
  if ((m = h.match(/^When (.+?) enters untapped$/))) {
    const o = readObject(m[1]);
    return o ? { on: 'enters', what: o, untapped: true } : null;
  }
  if ((m = h.match(/^Whenever (.+?) becomes tapped$/))) {
    const o = readObject(m[1]);
    return o ? { on: 'becomes_tapped', what: o } : null;
  }
  // "Whenever you tap a land for mana" (Mirari's Wake), "Whenever a player taps a land for mana" (Heartbeat of Spring).
  if ((m = h.match(/^Whenever (you|a player) taps? (an? .+?) for mana$/))) {
    const o = readObject(m[2]);
    return o ? { on: 'tapped_for_mana', what: m[1] === 'you' ? { ...o, controller: 'you' } : o } : null;
  }
  if ((m = h.match(/^Whenever (.+?) is tapped for mana$/))) {
    const o = readObject(m[1]);
    return o ? { on: 'tapped_for_mana', what: o } : null;
  }
  if (h === 'Whenever you attack') return { on: 'attack_declared', who: 'you' };
  // A Curse: "whenever enchanted player is attacked" (once per attack on them, 303.4).
  if (h === 'Whenever enchanted player is attacked') return { on: 'player_attacked', who: 'enchanted_player' };
  // "Whenever A or you cast a spell from anywhere other than your hand": either event.
  if ((m = h.match(/^(Whenever .+?) or (you cast .+)$/))) {
    const a = readTrigger(m[1]);
    const b = readTrigger(`Whenever ${m[2]}`);
    return a && b ? { on: 'any_of', events: [a, b] } : null;
  }
  // "enters from anywhere other than your hand", "cast a spell from anywhere other than your hand".
  if ((m = h.match(/^(?:When|Whenever) (.+?) enters from anywhere other than (?:your|a|its owner's) hand$/))) {
    const o = readObject(m[1]);
    return o ? { on: 'enters', what: o, notFrom: 'hand' } : null;
  }
  if ((m = h.match(/^Whenever (you|an opponent|a player) casts? (an? .+?) from anywhere other than (?:your|their) hand$/))) {
    const o = readObject(m[2]);
    return o ? { on: 'cast', what: { ...o, notCastFrom: ['hand'] }, who: m[1] === 'you' ? 'you' : m[1] === 'an opponent' ? 'opponent' : 'any' } : null;
  }
  // 903.9: "is put into the command zone [from anywhere]", "dies or is put into the command zone" (then from the battlefield).
  if ((m = h.match(/^Whenever (.+?) dies or is put into the command zone$/))) {
    const o = readObject(m[1]);
    return o ? { on: 'any_of', events: [{ on: 'dies', what: o }, { on: 'put_into_command_zone', what: o, from: 'battlefield' }] } : null;
  }
  if ((m = h.match(/^Whenever (.+?) is put into the command zone(?: from (anywhere|the battlefield))?$/))) {
    const o = readObject(m[1]);
    return o ? { on: 'put_into_command_zone', what: o, from: m[2] === 'the battlefield' ? 'battlefield' : 'anywhere' } : null;
  }
  // "Whenever this is dealt damage / combat damage / noncombat damage".
  if ((m = h.match(/^Whenever (.+?) is dealt (combat |noncombat )?damage$/))) {
    const o = readObject(m[1]);
    return o ? { on: 'dealt_damage', what: o, ...(m[2] ? { combat: m[2].trim() === 'combat' } : {}) } : null;
  }
  // 120.10: "Whenever one or more … are dealt excess (combat / noncombat) damage": one trigger for the batch.
  if ((m = h.match(/^Whenever (one or more )?(.+?) (?:is|are) dealt excess (combat |noncombat )?damage$/))) {
    const o = readObject(m[1] ? `each ${m[2]}` : m[2]);
    return o ? { on: 'dealt_damage', what: m[1] ? { ...o, quantifier: 'one_or_more' } : o, ...(m[3] ? { combat: m[3].trim() === 'combat' } : {}), excess: true } : null;
  }
  // 701.19: "Whenever an opponent searches their library".
  if ((m = h.match(/^Whenever (you|an opponent|a player) search(?:es)? (?:your|their) library$/))) {
    return { on: 'searches_library', who: m[1] === 'you' ? 'you' : m[1] === 'an opponent' ? 'opponent' : 'any' };
  }
  // 509.1h: "Whenever this attacks [a player] and isn't blocked".
  if ((m = h.match(/^Whenever (.+?) attacks( a player)? and isn't blocked$/))) {
    const o = readObject(m[1]);
    return o ? { on: 'becomes_unblocked', what: o, ...(m[2] ? { attacking: 'player' as const } : {}) } : null;
  }
  // "Whenever one or more non-Toy creatures you control attack a player": once for each player attacked.
  if ((m = h.match(/^Whenever one or more (other )?(.+?) attack a player$/))) {
    const o = readObject(`each ${m[2]}`);
    return o ? { on: 'attacks', what: { ...o, quantifier: 'one_or_more', ...(m[1] ? { notThis: true } : {}) }, target: 'player', perPlayerAttacked: true } : null;
  }
  // 605: "Whenever a mana ability of this creature resolves".
  if ((m = h.match(/^Whenever a mana ability of (.+?) resolves$/))) {
    const o = readObject(m[1]);
    return o ? { on: 'mana_ability_resolves', what: o } : null;
  }
  // "Whenever one or more [other] Dragons you control attack / die / enter": once for the batch (603.2c).
  if ((m = h.match(/^Whenever one or more (other )?(.+?) (attack|die|enter|leave the battlefield|deal combat damage to a player)$/))) {
    const o = readObject(`each ${m[2]}`);
    if (!o) return null;
    const what: ObjectSpec = { ...o, quantifier: 'one_or_more', ...(m[1] ? { notThis: true } : {}) };
    const on = { attack: 'attacks', die: 'dies', enter: 'enters', 'leave the battlefield': 'leaves', 'deal combat damage to a player': 'deals_combat_damage_to_player' }[m[3]] as 'attacks';
    return { on, what };
  }
  // "When you cast this spell": works while the card is a spell (the ability gets zone 'stack').
  if (h === 'When you cast this') return { on: 'cast', what: { quantifier: 'this' }, who: 'you' };
  // "Whenever a Clue you control is put into a graveyard from the battlefield."
  if ((m = h.match(/^(?:When|Whenever) (.+?) is put into (?:a|your|an opponent's) graveyard(?: from (the battlefield|anywhere))?$/))) {
    const o = readObject(m[1]);
    return o ? { on: 'put_into_graveyard', what: o, ...(m[2] ? { from: m[2] === 'anywhere' ? 'anywhere' as const : 'battlefield' as const } : {}) } : null;
  }
  // Keyword actions: "Whenever you proliferate", "Whenever a creature you control explores", "When this becomes monstrous".
  if ((m = h.match(/^Whenever (you|an opponent|a player) (investigates?|proliferates?|populates?|ventures? into the dungeon|becomes? the monarch|takes? the initiative)$/))) {
    const name = m[2].replace(/s?( into the dungeon| the monarch| the initiative)?$/, '').replace(/^become$/, 'monarch').replace(/^take$/, 'initiative').replace(/^venture$/, 'venture');
    return { on: 'keyword_action', name, who: m[1] === 'you' ? 'you' : m[1] === 'a player' ? 'any' : 'opponent' };
  }
  // 700.17.
  if (h === 'Whenever you face a dilemma') return { on: 'keyword_action', name: 'face a dilemma', who: 'you' };
  if ((m = h.match(/^(?:When|Whenever) (.+?) (explores|connives|becomes monstrous|adapts)$/))) {
    const o = /^this$/i.test(m[1]) ? { quantifier: 'this' as const } : readObject(m[1]);
    const name = { explores: 'explore', connives: 'connive', 'becomes monstrous': 'monstrosity', adapts: 'adapt' }[m[2]]!;
    return o ? { on: 'keyword_action', name, who: 'any', what: o } : null;
  }
  if ((m = h.match(/^Whenever you cast or copy (an? .+?)$/))) {
    const o = readObject(m[1]);
    return o ? { on: 'cast', what: o, who: 'you', orCopy: true } : null;
  }
  if ((m = h.match(/^Whenever (a player|an opponent) casts their (second|third) spell each turn$/))) {
    return { on: 'cast', what: { quantifier: 'a', noun: 'spell' }, who: m[1] === 'a player' ? 'any' : 'opponent', nth: m[2] === 'second' ? 2 : 3 };
  }
  if ((m = h.match(/^Whenever (you|an opponent|a player) (sacrifices?|discards?) (an? .+?)$/))) {
    const o = readObject(m[3]);
    const w = m[1] === 'you' ? 'you' : m[1] === 'an opponent' ? 'opponent' : 'any';
    if (o) return m[2].startsWith('sacrifice') ? { on: 'sacrifices', who: w, what: o } : { on: 'discards', who: w, what: o };
  }
  if ((m = h.match(/^At the beginning of (each combat|each end step|the end step|each upkeep|each player's upkeep|your first main phase|your second main phase)$/))) {
    const step = /combat/.test(m[1]) ? 'combat' : /end step/.test(m[1]) ? 'end' : /upkeep/.test(m[1]) ? 'upkeep' : /first/.test(m[1]) ? 'main1' : 'main2';
    return { on: 'step', step, whose: /^your/.test(m[1]) ? 'your' : 'each', ...(/second/.test(m[1]) ? { second: true } : {}) };
  }
  if ((m = h.match(/^(?:When|Whenever) (.+?) enters(?: the battlefield)?(?: under your control)?$/))) {
    if (/^a land you control$/i.test(m[1])) return { on: 'landfall', who: 'you' };
    const o = readObject(m[1]);
    return o ? { on: 'enters', what: o } : null;
  }
  if ((m = h.match(/^(?:When|Whenever) (.+?) dies$/))) {
    const o = readObject(m[1]);
    return o ? { on: 'dies', what: o } : null;
  }
  if ((m = h.match(/^(?:When|Whenever) (.+?) leaves the battlefield$/))) {
    const o = readObject(m[1]);
    return o ? { on: 'leaves', what: o } : null;
  }
  if ((m = h.match(/^Whenever (.+?) attacks$/))) {
    const o = readObject(m[1]);
    return o ? { on: 'attacks', what: o } : null;
  }
  // 509.1i / 509.3: "Whenever ~ blocks", "Whenever ~ becomes blocked".
  if ((m = h.match(/^Whenever (.+?) (blocks|becomes blocked)$/))) {
    const o = readObject(m[1]);
    return o ? { on: m[2] === 'blocks' ? 'blocks' : 'becomes_blocked', what: o } : null;
  }
  // 509.3b: "blocks a creature" triggers once for each attacker it blocks.
  if ((m = h.match(/^Whenever (.+?) blocks a creature$/))) {
    const o = readObject(m[1]);
    return o ? { on: 'blocks', what: o, perAttacker: true } : null;
  }
  if ((m = h.match(/^Whenever (.+?) deals (combat )?damage to (an opponent|a player|a creature)$/)) && !(m[2] && m[3] === 'a player')) {
    const o = readObject(m[1]);
    return o ? { on: 'deals_damage', what: o, to: m[3] === 'an opponent' ? 'opponent' : m[3] === 'a player' ? 'player' : 'creature', ...(m[2] ? { combat: true } : {}) } : null;
  }
  if ((m = h.match(/^Whenever (.+?) deals combat damage to a player$/))) {
    const o = readObject(m[1]);
    return o ? { on: 'deals_combat_damage_to_player', what: o } : null;
  }
  if ((m = h.match(/^Whenever (you|an opponent|a player) casts? (an? .+?|your first .+?)$/))) {
    const o = readObject(m[2].replace(/^your first /, 'a '));
    const w = m[1] === 'you' ? 'you' : m[1] === 'an opponent' ? 'opponent' : 'any';
    return o ? { on: 'cast', what: o, who: w } : null;
  }
  // 507.1 / 505.1: "combat on your turn", "your precombat (postcombat) main phase".
  if ((m = h.match(/^At the beginning of combat on (your|each opponent's|each player's) turn$/))) {
    return { on: 'step', step: 'combat', whose: m[1] === 'your' ? 'your' : m[1] === 'each player\'s' ? 'each' : 'opponent' };
  }
  if ((m = h.match(/^At the beginning of (your|each) (precombat|postcombat|first|second) main phase$/))) {
    return { on: 'step', step: /^(precombat|first)$/.test(m[2]) ? 'main1' : 'main2', whose: m[1] === 'your' ? 'your' : 'each', ...(m[2] === 'second' ? { second: true } : {}) };
  }
  if ((m = h.match(/^At the beginning of (your|each|each opponent's) (upkeep|end step|draw step|combat on your turn)$/))) {
    const step = m[2] === 'end step' ? 'end' : m[2] === 'draw step' ? 'draw' : m[2].startsWith('combat') ? 'combat' : 'upkeep';
    const whose = m[1] === 'your' ? 'your' : m[1] === 'each' ? 'each' : 'opponent';
    return { on: 'step', step, whose };
  }
  // A Curse: "at the beginning of enchanted player's upkeep" (303.4).
  if ((m = h.match(/^At the beginning of enchanted player's (upkeep|end step|draw step)$/))) {
    return { on: 'step', step: m[1] === 'end step' ? 'end' : m[1] === 'draw step' ? 'draw' : 'upkeep', whose: 'enchanted_player' };
  }
  if ((m = h.match(/^Whenever (you|an opponent) (gains? life|loses? life|draws? a card)$/))) {
    const w = m[1] === 'you' ? 'you' : 'opponent';
    if (m[2].startsWith('lose')) return { on: 'loses_life', who: w };
    return m[2].startsWith('gain') ? { on: 'gains_life', who: w } : { on: 'draws', who: w };
  }
  return null;
}

/**
 * "a Forest or Swamp card from your hand", "an Elf card", "a green card": what a reveal asks for
 * (a cost, or "as this enters, you may reveal"). Creature types aren't in the reader's word list,
 * so a capitalised "Elf"/"Dragon" is read as a subtype.
 */
function readRevealed(phrase: string): ObjectSpec | null {
  const p = phrase.replace(/ from your hand$/, '');
  const typed = p.match(/^an? ([A-Z][a-z]+(?: or [A-Z][a-z]+)*) card$/);
  return readObject(`${p} from your hand`) ?? (typed ? { quantifier: 'a', noun: 'card', subtypes: typed[1].split(' or '), zone: 'hand', controller: 'you' } : null);
}

function readCosts(text: string): Cost[] {
  return text.split(/, /).map((part): Cost => {
    const p = part.trim();
    if (p === '{T}') return { kind: 'tap' };
    if (p === '{Q}') return { kind: 'untap' };
    if (/^(\{[^}]+\})+$/.test(p)) return { kind: 'mana', mana: p };
    if (/^[+−-]?\d+$/.test(p)) return { kind: 'loyalty', amount: Number(p.replace('−', '-')) };
    let m = p.match(/^Sacrifice (.+)$/i);
    if (m) {
      const o = readObject(m[1]);
      if (o) return { kind: 'sacrifice', what: o };
      // "Sacrifice three nonland permanents", "Sacrifice two Treasures".
      const n = m[1].match(/^(\w+) (.+)$/);
      const count = n && readNumber(n[1]);
      const many = n && typeof count === 'number' && count > 1 ? readObject(`each ${n[2]}`) : null;
      if (many) return { kind: 'sacrifice', what: { ...many, quantifier: 'a', count: count as number } };
    }
    // "Tap an untapped creature you control", "Tap two untapped artifacts you control".
    m = p.match(/^Tap (an|\w+) untapped (.+)$/i);
    if (m && typeof readNumber(m[1]) === 'number') {
      const count = readNumber(m[1]) as number;
      const o = readObject(count === 1 ? `a ${m[2]}` : `each ${m[2]}`);
      if (o) return { kind: 'tap_other', what: { ...o, quantifier: 'a', ...(count > 1 ? { count } : {}), is: [...(o.is ?? []), 'untapped'] } };
    }
    m = p.match(/^Pay life equal to (.+)$/i);
    if (m) { const n = xAmount(m[1]); if (n) return { kind: 'pay_life', amount: n }; }
    m = p.match(/^Pay (\w+) life$/i);
    if (m && readNumber(m[1]) !== null) return { kind: 'pay_life', amount: readNumber(m[1])! };
    if (/^Pay life equal to the number of colors in your commanders?'s? color identity$/i.test(p)) return { kind: 'pay_life', amount: { ref: 'commander_identity_colors' } };
    m = p.match(/^Discard (\w+) cards?$/i);
    if (m && readNumber(m[1]) !== null) return { kind: 'discard', amount: readNumber(m[1])! };
    m = p.match(/^Reveal (an? .+? card) from your hand$/);
    if (m) {
      const o = readRevealed(m[1]);
      if (o) return { kind: 'reveal', what: o };
    }
    // "Mill a card", "Mill two cards" as a cost.
    m = p.match(/^Mill (an?|\w+) cards?$/i);
    if (m && typeof readNumber(m[1]) === 'number') return { kind: 'mill', amount: readNumber(m[1]) as number };
    if (/^Discard this$/i.test(p)) return { kind: 'discard', amount: 1, what: { quantifier: 'this' } };
    if (/^Exile this(?: from your (?:hand|graveyard))?$/i.test(p)) return { kind: 'exile', what: { quantifier: 'this' } };
    m = p.match(/^Remove (\w+) ([+-]1\/[+-]1|\w+) counters? from this$/i);
    if (m && readNumber(m[1]) !== null) return { kind: 'remove_counters', counter: m[2].toLowerCase(), amount: readNumber(m[1])!, from: { quantifier: 'this' } };
    return { kind: 'unparsed', text: p };
  });
}

/** "you control five or more lands", "you control a Swamp or a Mountain" → structured; anything else stays as text. */
export function readCondition(text: string): Condition {
  // "an opponent controls more lands than you": any single opponent does.
  let m = text.match(/^an opponent controls more (.+?) than you$/i);
  if (m) {
    const o = readObject(`each ${m[1]}`);
    if (o) return { kind: 'compare', left: { countOf: { ...o, quantifier: 'each', controller: 'any_opponent' } }, op: '>', right: { countOf: { ...o, quantifier: 'each', controller: 'you' } } };
  }
  // "you have six or more unspent mana".
  m = text.match(/^you have (\w+) or more unspent mana$/i);
  if (m && NUMBER_WORDS[m[1].toLowerCase()] !== undefined) return { kind: 'compare', left: { ref: 'unspent_mana', of: 'you' }, op: '>=', right: NUMBER_WORDS[m[1].toLowerCase()] };
  // "this is the fourth time this ability has resolved this turn".
  m = text.match(/^this is the (first|second|third|fourth|fifth|sixth|seventh) time this ability has resolved this turn$/i);
  if (m) return { kind: 'compare', left: { ref: 'times_resolved_this_turn' }, op: '==', right: ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh'].indexOf(m[1].toLowerCase()) + 1 };
  m = text.match(/^you control (an? .+) other than this$/i);
  if (m) {
    const o = readObject(m[1]);
    if (o) return { kind: 'controls', who: 'you', what: { ...o, notThis: true }, atLeast: 1 };
  }
  if (/^this was kicked$|^it was kicked$/i.test(text)) return { kind: 'kicked' };
  // 702.174k, 702.166c: known from the cast, never asked.
  if (/^(?:the|its) gift was promised$/i.test(text)) return { kind: 'gift_promised' };
  if (/^(?:the|its) gift wasn't promised$/i.test(text)) return { kind: 'not', of: { kind: 'gift_promised' } };
  if (/^(?:this spell|this|it) was bargained$/i.test(text)) return { kind: 'bargained' };
  if (/^this is suspected$/i.test(text)) return { kind: 'suspected' };
  // 702.112b, 701.37b: "if it isn't renowned", "as long as this creature is monstrous".
  const mark = text.match(/^(?:this(?: creature| permanent)?|it) (is|isn't|is not) (renowned|monstrous)$/i);
  if (mark) { const kind = mark[2].toLowerCase() as 'renowned' | 'monstrous'; return mark[1].toLowerCase() === 'is' ? { kind } : { kind: 'not', of: { kind } }; }
  if (/^you played a land this turn$/i.test(text)) return { kind: 'this_turn', event: { on: 'land_played', who: 'you' } };
  if (/^you(?:'ve)? gained life this turn$/i.test(text)) return { kind: 'this_turn', event: { on: 'gains_life', who: 'you' } };
  if (/^you attacked this turn$/i.test(text)) return { kind: 'this_turn', event: { on: 'attack_declared', who: 'you' } };
  // "your opponents control seven or more lands": all of them together.
  m = text.match(/^your opponents control (\w+) or more (.+)$/i);
  if (m && typeof readNumber(m[1]) === 'number') {
    const o = readObject(`each ${m[2]}`);
    if (o) return { kind: 'compare', left: { countOf: { ...o, quantifier: 'each', controller: 'opponent' } }, op: '>=', right: readNumber(m[1]) as number };
  }
  if (/^you cast it$/i.test(text)) return { kind: 'was_cast' };
  // "it had one or more +1/+1 counters on it" / "it had no -1/-1 counters on it" (as it last was, 603.10a).
  m = text.match(/^it had (one or more|no) ([+-]1\/[+-]1|\w+) counters on it$/i);
  if (m) return { kind: 'compare', left: { counters: m[2].toLowerCase(), on: { quantifier: 'that' } }, op: /^no$/i.test(m[1]) ? '==' : '>=', right: /^no$/i.test(m[1]) ? 0 : 1 };
  // "it's attacking the player with the most life or tied for most life" (as dethrone, 702.105a).
  if (/^(?:it's|this is|it is) attacking the player with the most life or tied for (?:the )?most life$/i.test(text)) return { kind: 'compare', left: { ref: 'life_total', of: 'that_player' }, op: '>=', right: { ref: 'greatest_life_total' } };
  // "mana from a Treasure was spent to cast it".
  m = text.match(/^mana from (an? .+?) was spent to cast (?:it|this|this spell)$/i);
  if (m) {
    const o = readObject(m[1]);
    if (o) return { kind: 'mana_spent_from', what: { ...o, quantifier: 'a' } };
  }
  // "it's the declare attackers step" and the like.
  m = text.match(/^it's (?:the|your) (declare attackers step|declare blockers step|combat damage step|upkeep|end step|draw step)$/i);
  if (m) return stepCondition(m[1], /^it's your/i.test(text));
  // "you have one or fewer cards in hand", "you have seven or more cards in hand".
  m = text.match(/^you have (\w+) or (fewer|more) cards in (?:your )?hand$/i);
  if (m && typeof readNumber(m[1]) === 'number') return { kind: 'compare', left: { ref: 'cards_in_hand' }, op: m[2].toLowerCase() === 'fewer' ? '<=' : '>=', right: readNumber(m[1]) as number };
  // "there are four or more historic cards in your graveyard", "there are fewer than eight cards in your graveyard".
  m = text.match(/^there are (?:(\w+) or more|fewer than (\w+)) (.*?)cards in your graveyard$/i);
  if (m && typeof readNumber(m[1] ?? m[2]) === 'number') {
    const kind = m[3].trim().toLowerCase();
    const what: ObjectSpec | null = !kind ? { quantifier: 'each', noun: 'card', zone: 'graveyard', controller: 'you' }
      : kind === 'historic' ? { quantifier: 'each', noun: 'card', is: ['historic'], zone: 'graveyard', controller: 'you' }
      : kind === 'permanent' ? { quantifier: 'each', noun: 'card', notTypes: ['instant', 'sorcery'], zone: 'graveyard', controller: 'you' }
      : (() => { const o = readObject(`each ${kind} card`); return o ? { ...o, quantifier: 'each' as const, zone: 'graveyard' as const, controller: 'you' as const } : null; })();
    if (what) return { kind: 'compare', left: { countOf: what }, op: m[1] ? '>=' : '<', right: readNumber(m[1] ?? m[2]) as number };
  }
  if (/^this is tapped$/i.test(text)) return { kind: 'that_is', what: { quantifier: 'this', is: ['tapped'] } };
  m = text.match(/^you control (\w+) or (more|fewer) (other )?(.+)$/i);
  if (m && typeof readNumber(m[1]) === 'number') {
    const o = readObject(`${m[3] ? 'another' : 'a'} ${m[4]}`);
    const n = readNumber(m[1]) as number;
    if (o) return { kind: 'controls', who: 'you', what: o, ...(m[2] === 'more' ? { atLeast: n } : { fewerThan: n + 1 }) };
  }
  m = text.match(/^you control (an? .+)$/i);
  if (m) {
    const o = readObject(m[1].replace(/ or an? /g, ' or '));
    if (o) return { kind: 'controls', who: 'you', what: o, atLeast: 1 };
  }
  return text;
}

/** A step named in words, as a condition ("during the declare attackers step", "during your upkeep"). */
function stepCondition(words: string, yours = false): Condition {
  const step = ({ 'declare attackers step': 'declare_attackers', 'declare blockers step': 'declare_blockers', 'combat damage step': 'combat_damage', upkeep: 'upkeep', 'end step': 'end', 'draw step': 'draw' } as const)[words.toLowerCase() as 'upkeep'];
  return { kind: 'step', step, ...(yours ? { whose: 'your' as const } : {}) };
}

/** Statics and replacements written as whole sentences. Tried before triggers and costs. */
const MANA_OF_COLOUR: Record<string, string> = { white: '{W}', blue: '{U}', black: '{B}', red: '{R}', green: '{G}', colorless: '{C}' };

function readWholeLine(line: string, ctx: ReaderContext): Ability[] | null {
  const l = line.replace(/\.$/, '');
  const st = (effect: StaticEffect): Ability[] => [staticAbility(effect)];
  // "As you cascade, you may put a land card from among the exiled cards onto the battlefield tapped" (702.85).
  if (/^As you cascade, you may put a land card from among the exiled cards onto the battlefield( tapped)?$/i.test(l)) return st({ kind: 'as_you_cascade', put: { quantifier: 'a', noun: 'card', types: ['land'] }, ...(/ tapped$/i.test(l) ? { tapped: true } : {}) });
  let m: RegExpMatchArray | null;
  if (/^You have no maximum hand size$/.test(l)) return st({ kind: 'no_max_hand_size', who: 'you' });
  // 500.5 replaced: "If you would lose unspent mana, that mana becomes red instead." / "You don't lose unspent red mana as steps and phases end."
  m = l.match(/^If you would lose unspent mana, that mana becomes (white|blue|black|red|green|colorless) instead$/i);
  if (m) return st({ kind: 'keep_mana', who: 'you', becomes: MANA_OF_COLOUR[m[1].toLowerCase()] });
  m = l.match(/^You don't lose unspent (white|blue|black|red|green|colorless) mana as steps and phases end$/i);
  if (m) return st({ kind: 'keep_mana', who: 'you', only: [MANA_OF_COLOUR[m[1].toLowerCase()]] });
  if (/^You don't lose unspent mana as steps and phases end$/i.test(l)) return st({ kind: 'keep_mana', who: 'you' });
  // The Aura that brings a creature card back ("enchant creature card in a graveyard"): this line is what
  // the engine does as that Aura enters (return the card under your control, attach, sacrifice it when the
  // Aura leaves), so it adds no ability of its own.
  if (/^When this enters, if it's on the battlefield, it loses "enchant creature card in a graveyard" and gains "enchant creature put onto the battlefield with this\." Return enchanted creature card to the battlefield under your control and attach this to it\. When this leaves the battlefield, that creature's controller sacrifices it$/i.test(l)) return [];
  // 700.5: "As long as your devotion to white and black is less than seven, this isn't a creature" (the Theros Gods).
  if ((m = l.match(/^As long as your devotion to (white|blue|black|red|green)(?: and (white|blue|black|red|green))? is less than (\w+), this isn't a creature$/i)) && typeof readNumber(m[3]) === 'number') {
    return [{ kind: 'static', effect: { kind: 'animate', what: { quantifier: 'this' }, removeTypes: ['creature'], layer: '4' }, condition: { kind: 'compare', left: { devotion: [m[1], m[2]].filter(Boolean).map((c) => c.toLowerCase()) }, op: '<', right: readNumber(m[3]) as number } }];
  }
  // "Enchanted creature gets +2/+2 and is goaded" (the Impetus Auras): goaded for as long as the Aura is on it (701.15).
  if ((m = l.match(/^(.+?) (?:gets? ([+-]\d+)\/([+-]\d+) and )?is goaded$/i))) {
    const o = readObject(m[1]);
    if (o && o.quantifier !== 'target') return [...(m[2] ? st({ kind: 'pump_all', what: o, power: Number(m[2]), toughness: Number(m[3]), layer: '7c' }) : []), ...st({ kind: 'goaded', what: o })];
  }
  // 508.1c / 509.1b: "This can only attack alone", "This can't attack alone", "This can't block alone".
  if ((m = l.match(/^(this|.+?) (can only|can't) (attack|block) alone$/i))) {
    const o = /^this(?: creature)?$/i.test(m[1]) ? { quantifier: 'this' as const } : readObject(m[1]);
    if (o && o.quantifier !== 'target') return st({ kind: 'cant', what: o, action: m[3].toLowerCase() as 'attack' | 'block', detail: /only/i.test(m[2]) ? 'unless_alone' : 'alone' });
  }
  // "This can't attack or block unless you control at least three other creatures."
  if ((m = l.match(/^(this|.+?) can't attack or block unless (.+)$/i))) {
    const o = /^this$/i.test(m[1]) ? { quantifier: 'this' as const } : readObject(m[1]);
    const c = readCondition(m[2].replace(/^you control at least (\w+) /i, 'you control $1 or more '));
    if (o && typeof c !== 'string') return (['attack', 'block'] as const).map((action): Ability => ({ kind: 'static', effect: { kind: 'cant', what: o, action }, condition: { kind: 'not', of: c } }));
  }
  // "As long as you have one or fewer cards in hand, this has vigilance and haste" / "This has indestructible as long as …": a static under a condition the engine can count.
  if ((m = l.match(/^As long as (.+?), (.+)$/i) ?? l.match(/^(.+?) as long as (.+)$/i))) {
    const [cond, rest] = /^As long as /i.test(l) ? [m[1], m[2]] : [m[2], m[1]];
    const c = readCondition(cond);
    const e = typeof c === 'string' ? null : readStatic(rest);
    if (e && typeof c !== 'string') return [{ kind: 'static', effect: e, condition: c }];
  }
  // 402.2: "Your maximum hand size is increased by one", "Each opponent's maximum hand size is reduced by two", "… is ten".
  if ((m = l.match(/^(Your|Each opponent's|Each player's) maximum hand size is (increased|reduced) by (\w+)$/i)) && typeof readNumber(m[3]) === 'number') {
    const who = /^your$/i.test(m[1]) ? 'you' : /opponent/i.test(m[1]) ? 'each_opponent' : 'each_player';
    return st({ kind: 'hand_size', who, delta: (m[2].toLowerCase() === 'increased' ? 1 : -1) * (readNumber(m[3]) as number) });
  }
  if ((m = l.match(/^(Your|Each opponent's|Each player's) maximum hand size is (\w+)$/i)) && typeof readNumber(m[2]) === 'number') {
    const who = /^your$/i.test(m[1]) ? 'you' : /opponent/i.test(m[1]) ? 'each_opponent' : 'each_player';
    return st({ kind: 'hand_size', who, set: readNumber(m[2]) as number });
  }
  if (/^Counters remain on (this|.+?) as it moves to any zone other than a player's hand or library$/.test(l)) return st({ kind: 'counters_remain' });
  // 702.8a: Vedalken Orrery, Leyline of Anticipation; "creature spells" and the like narrow it.
  if ((m = l.match(/^You may cast (.*?)spells as though they had flash$/))) {
    const o = m[1].trim() ? readObject(`each ${m[1].trim()} spell`) : { quantifier: 'each' as const, noun: 'spell' as const };
    if (o) return st({ kind: 'cast_as_though_flash', who: 'you', what: o });
  }
  // 401.5: the top card of a library kept revealed.
  if (/^Play with the top card of your library revealed$/i.test(l)) return st({ kind: 'top_revealed', who: 'you' });
  if (/^Players play with the top card of their libraries revealed$/i.test(l)) return st({ kind: 'top_revealed', who: 'each_player' });
  // Hands kept revealed (701.20a: to every player) for as long as this applies; or looked at by its controller only.
  if (/^Your opponents play with their hands revealed$/i.test(l)) return st({ kind: 'hand_revealed', who: 'each_opponent' });
  if (/^Players play with their hands revealed$/i.test(l)) return st({ kind: 'hand_revealed', who: 'each_player' });
  if (/^Play with your hand revealed$/i.test(l)) return st({ kind: 'hand_revealed', who: 'you' });
  if (/^You may look at (?:each opponent's hand|the cards in your opponents' hands) any time$/i.test(l)) return st({ kind: 'hand_revealed', who: 'each_opponent', lookers: 'you' });
  if ((m = l.match(/^You may play (an|two|three) additional lands? on each of your turns$/))) {
    return st({ kind: 'extra_land', who: 'you', amount: readNumber(m[1]) as number });
  }
  // 709.5e: the cost of the special action that unlocks a Room's door.
  if ((m = l.match(/^Unlock costs (you|your opponents) pay cost \{(\d+)\} (less|more)$/))) {
    return st({ kind: 'unlock_cost_change', delta: `${m[3] === 'less' ? '-' : '+'}{${m[2]}}`, who: m[1] === 'you' ? 'you' : 'opponent' });
  }
  if ((m = l.match(/^(?:(.+?) s|S)pells (you|your opponents) cast( with mana value (\d+) or (greater|less))? cost \{(\d+)\} (less|more) to cast$/))) {
    const r = m[1] ? readObject(`each ${m[1]} spell`) : { quantifier: 'each' as const, noun: 'spell' as const };
    // "Instant and sorcery spells": each spell that's either (a card can't be both).
    const o: ObjectSpec | null = r && r.types && r.types.length > 1 ? { ...r, types: undefined, anyTypes: r.types } : r;
    if (o) {
      if (m[3]) o.stat = { stat: 'mana_value', op: m[5] === 'greater' ? '>=' : '<=', value: Number(m[4]) };
      return st({ kind: 'cost_change', what: o, delta: `${m[7] === 'less' ? '-' : '+'}{${m[6]}}`, who: m[2] === 'you' ? 'you' : 'opponent' });
    }
  }
  // 613.1f: "Enchanted creature loses all abilities [and has base power and toughness 1/1]", "Creatures your opponents control lose all abilities".
  if ((m = l.match(/^(.+?) loses? all abilities(?: and (?:have|has) base power and toughness (\d+)\/(\d+))?$/))) {
    const o = readObject(m[1]);
    if (o && !/target/.test(o.quantifier)) return [...st({ kind: 'grant_all', what: o, keywords: [], removeAll: true, layer: '6' }), ...(m[2] ? st({ kind: 'set_pt', what: o, power: Number(m[2]), toughness: Number(m[3]), layer: '7b', withLoss: true }) : [])];
  }
  // "Enchanted creature loses all abilities and is a green and white Citizen creature with base power and toughness 1/1
  // [named …] [in addition to its other types]", and "… is an Insect artifact creature with base power and toughness 0/1
  // and has indestructible, and it loses all other abilities, card types, and creature types": types (layer 4), colours (5),
  // no abilities (6), base power and toughness (7b). Without "in addition", the types named replace the ones it had.
  if ((m = l.match(/^(.+?) loses all abilities and is an? (.+?) with base power and toughness (\d+)\/(\d+)( named .+?)?( in addition to its other types)?$/))
    ?? (m = l.match(/^(.+?) is an? (.+?) with base power and toughness (\d+)\/(\d+)()() and has ([a-z ]+?), and it loses all other abilities, card types, and creature types$/))) {
    const o = readObject(m[1]);
    const words = m[2].split(/\s+/).filter((w) => w !== 'and');
    const colors = words.filter((w) => COLORS.includes(w));
    const types = words.filter((w) => CARD_TYPES.includes(w));
    const subtypes = words.filter((w) => !COLORS.includes(w) && !CARD_TYPES.includes(w));
    if (o && !/target/.test(o.quantifier) && types.length && subtypes.every((w) => /^[A-Z]/.test(w))) return [
      ...st({ kind: 'animate', what: o, ...(m[6] ? { addTypes: types, addSubtypes: subtypes } : { setTypes: types, setSubtypes: subtypes }), ...(colors.length ? { colors } : {}), power: Number(m[3]), toughness: Number(m[4]), loseAbilities: true, layer: '4' }),
      ...(m[7] ? st({ kind: 'grant_all', what: o, keywords: m[7].split(/, and |, | and /), layer: '6' }) : []),
      // A new name has no place in the record yet: said, so the players know.
      ...(m[5] ? [{ kind: 'unparsed' as const, text: `${m[1]} is${m[5]}.` }] : []),
    ];
  }
  // 613.4b: "Creatures you control have base power and toughness 4/4" / "… each equal to the number of creatures you control".
  if ((m = l.match(/^(.+?) (?:have|has) base power and toughness (?:(\d+)\/(\d+)|each equal to (.+))$/))) {
    const o = readObject(m[1]);
    const n = m[4] ? xAmount(m[4]) : null;
    if (o && (m[2] || n)) return st({ kind: 'set_pt', what: o, power: m[2] ? Number(m[2]) : n!, toughness: m[3] ? Number(m[3]) : n!, layer: '7b' });
  }
  // 604.3: a characteristic-defining ability, "this creature's power and toughness are each equal to the number of lands you control".
  if ((m = l.match(/^this's power and toughness are each equal to (.+)$/))) {
    const n = xAmount(m[1]);
    if (n) return st({ kind: 'set_pt', what: { quantifier: 'this' }, power: n, toughness: n, layer: '7a' });
  }
  // Linvala, Keeper of Silence; Cursed Totem.
  if ((m = l.match(/^Activated abilities of (.+?) can't be activated$/))) {
    const o = readObject(m[1]);
    if (o) return st({ kind: 'cant', what: o, action: 'activate_abilities' });
  }
  // Propaganda, Ghostly Prison (508.1d: a cost to attack, per attacking creature).
  if ((m = l.match(/^Creatures can't attack you( or planeswalkers you control)? unless their controller pays ((?:\{[^}]+\})+) for each (?:creature they control that's attacking you|of those creatures)$/))) {
    return st({ kind: 'cant', what: { quantifier: 'each', types: ['creature'] }, action: 'attack_you', unless: { who: 'its_controller', costs: [{ kind: 'mana', mana: m[2] }], per: { quantifier: 'each', types: ['creature'], controller: 'that_player', is: ['attacking'], attackingWhom: 'you' } }, ...(m[1] ? { planeswalkers: true } : {}) });
  }
  // The same with a counted cost: "pays {X} for each of those creatures, where X is the number of enchantments you control".
  if ((m = l.match(/^Creatures can't attack you( or planeswalkers you control)? unless their controller pays \{X\} for each of those creatures, where X is the number of (.+)$/))) {
    const o = readObject(m[2]);
    if (o) return st({ kind: 'cant', what: { quantifier: 'each', types: ['creature'] }, action: 'attack_you', unless: { who: 'its_controller', costs: [{ kind: 'mana_amount', amount: { countOf: o } }] }, ...(m[1] ? { planeswalkers: true } : {}) });
  }
  // 508.1c: "Creatures with flying can't attack you or planeswalkers you control."
  if ((m = l.match(/^Creatures(?: with (flying|reach|trample|haste|menace|deathtouch|first strike|double strike))? can't attack you( or planeswalkers you control)?$/))) {
    return st({ kind: 'cant', what: { quantifier: 'each', types: ['creature'], ...(m[1] ? { hasKeyword: m[1] } : {}) }, action: 'attack_you', ...(m[2] ? { planeswalkers: true } : {}) });
  }
  // 508.1c, 509.1b: a cap on the whole declaration ("No more than one creature can attack each combat").
  if ((m = l.match(/^No more than (one|two|three) creatures? can (attack|block) each combat$/))) {
    const limit = readNumber(m[1]) as number;
    return st(m[2] === 'attack' ? { kind: 'cant', action: 'attack', limit } : { kind: 'cant', who: 'each_player', action: 'block', limit });
  }
  // 508.1d, 509.1c: requirements on the creature itself.
  if ((m = l.match(/^this(?: creature)? (attacks|blocks) each combat if able$/i))) return st({ kind: 'must', what: { quantifier: 'this' }, action: m[1] === 'attacks' ? 'attack' : 'block' });
  if (/^this(?: creature)? must be blocked if able$/i.test(l)) return st({ kind: 'must', what: { quantifier: 'this' }, action: 'be_blocked' });
  if ((m = l.match(/^(Players|Your opponents) can't gain life$/))) return st({ kind: 'cant', who: m[1] === 'Players' ? 'each_player' : 'each_opponent', action: 'gain_life' });
  // Crucible of Worlds, Courser of Kruphix; "You may look at the top card of your library any time."
  if ((m = l.match(/^You may play lands from (your graveyard|the top of your library)$/))) {
    return st({ kind: 'play_from', who: 'you', what: { quantifier: 'each', types: ['land'], noun: 'card' }, zone: m[1] === 'your graveyard' ? 'graveyard' : 'library_top', mode: 'play' });
  }
  if (/^You may look at the top card of your library any time$/.test(l)) return st({ kind: 'look_at_top', who: 'you' });
  if ((m = l.match(/^this costs \{(\d+)\} less to cast for each (.+)$/))) {
    const per = perAmount(m[2]);
    if (per) return st({ kind: 'cost_change', what: { quantifier: 'this' }, delta: `-{${m[1]}}`, per });
  }
  if (/^If you control a commander, you may cast this without paying its mana cost$/.test(l)) {
    return st({ kind: 'alt_cost', costs: 'free', condition: { kind: 'controls', who: 'you', what: { quantifier: 'a', noun: 'permanent', is: ['commander'] }, atLeast: 1 } });
  }
  if (/^You can't play lands$/.test(l)) return st({ kind: 'cant', who: 'you', action: 'play_lands' });
  if (/^Your opponents can't cast spells during your turn$/.test(l)) {
    return st({ kind: 'cant', who: 'each_opponent', action: 'cast_spells', during: 'your_turn' });
  }
  if ((m = l.match(/^Each land is an? (Plains|Island|Swamp|Mountain|Forest) in addition to its other land types$/))) {
    return st({ kind: 'add_types', what: { quantifier: 'each', types: ['land'] }, subtypes: [m[1]], layer: '4' });
  }
  if ((m = l.match(/^(.+?) gets? ([+-]\d+)\/([+-]\d+) for each (.+)$/))) {
    const o = readObject(m[1]);
    const per = perAmount(m[4]);
    const mult = (n: number): Amount => (n === 1 ? per! : n === 0 ? 0 : { multiply: per!, by: n });
    if (o && per) return st({ kind: 'pump_all', what: o, power: mult(Number(m[2])), toughness: mult(Number(m[3])), layer: '7c' });
  }
  // "Equipped creature gets +1/+1 and has trample and lifelink."
  if ((m = l.match(/^(.+?) (gets? [+-]\d+\/[+-]\d+) and (has|have) (.+)$/))) {
    const a = readStatic(`${m[1]} ${m[2]}`);
    const b = readStatic(`${m[1]} ${m[3]} ${m[4]}`);
    if (a && b) return [...st(a), ...st(b)];
  }
  if ((m = l.match(/^(.+?) can't be blocked and (has|have) (.+)$/))) {
    const a = readStatic(`${m[1]} can't be blocked`);
    const b = readStatic(`${m[1]} ${m[2]} ${m[3]}`);
    if (a && b) return [...st(a), ...st(b)];
  }
  // Quoted abilities: 'Lands you control have "{T}: Add one mana of any color."'
  if ((m = line.match(/^(.+?) (?:have|has) "([^"]+)"$/))) {
    const o = readObject(m[1]);
    if (o) return st({ kind: 'grant_all', what: o, keywords: [], abilities: readLine(m[2], false, ctx), layer: '6' });
  }

  // Replacement effects.
  const rp = (effect: Extract<Ability, { kind: 'replacement' }>['effect']): Ability[] => [{ kind: 'replacement', effect }];
  if ((m = l.match(/^As this enters, you may pay (\w+) life\. If you don't, (?:it|this) enters tapped$/)) && readNumber(m[1]) !== null) {
    return rp({ kind: 'enters_tapped', unlessPays: [{ kind: 'pay_life', amount: readNumber(m[1])! }] });
  }
  if ((m = l.match(/^As this enters, you may reveal (an? .+? card) from your hand\. If you don't, (?:it|this) enters tapped$/))) {
    const o = readRevealed(m[1]);
    if (o) return rp({ kind: 'enters_tapped', unlessPays: [{ kind: 'reveal', what: o }] });
  }
  if ((m = l.match(/^As this enters, choose a (creature type|color)$/))) {
    return rp({ kind: 'as_enters_choose', choice: m[1] === 'color' ? 'color' : 'creature_type' });
  }
  if ((m = l.match(/^this enters with (\w+) ([+-]1\/[+-]1|\w+) counters? on it$/)) && readNumber(m[1]) !== null) {
    return rp({ kind: 'enters_with_counters', counter: m[2].toLowerCase(), amount: readNumber(m[1])! });
  }
  // "This enters with an indestructible counter on it if you cast it from your hand" (614.12).
  if ((m = l.match(/^this enters with (an?|\w+) ([+-]1\/[+-]1|\w+) counters? on it if you cast it from your hand$/)) && (/^an?$/.test(m[1]) || readNumber(m[1]) !== null)) {
    return rp({ kind: 'enters_with_counters', counter: m[2].toLowerCase(), amount: /^an?$/.test(m[1]) ? 1 : readNumber(m[1])!, condition: { kind: 'cast_from_hand' } });
  }
  // Clone: "You may have this enter as a copy of any creature on the battlefield[, except it's an artifact in addition to its other types]."
  if ((m = l.match(/^(You may have )?this (?:enter|enters) as a copy of (?:any|an?) (.+?) on the battlefield(?:, except (?:it's|it is) an? (\w+) in addition to its other types)?$/))) {
    const o = readObject(`a ${m[2]}`);
    if (o) return rp({ kind: 'enters_as_copy', of: { ...o, quantifier: 'a', zone: 'battlefield' }, ...(m[1] ? { optional: true } : {}), ...(m[3] ? { exceptions: { addTypes: [m[3].toLowerCase()] } } : {}) });
  }
  // Rest in Peace, Leyline of the Void: "If a card [an opponent owns] would be put into a graveyard from anywhere, exile it instead."
  if ((m = l.match(/^If a (card or token|card|nontoken creature) (an opponent owns |you own )?would be put into (a|an opponent's|your) graveyard from anywhere, exile it instead$/))) {
    // (404.1: a graveyard holds only its owner's cards, so whose graveyard it is says whose card; and a token is no card, 111.6.)
    const whose = m[2] ?? m[3];
    const owner = whose === 'a' ? undefined : whose.startsWith('an opponent') ? 'opponent' as const : 'you' as const;
    const what: ObjectSpec = { quantifier: 'a', ...(m[1] === 'card' ? { noun: 'card' as const } : {}), ...(m[1] === 'nontoken creature' ? { types: ['creature'], is: ['nontoken' as const] } : {}), ...(owner ? { owner } : {}) };
    return rp({ kind: 'instead', event: { on: 'put_into_graveyard', what, from: 'anywhere' }, effects: [{ kind: 'exile', what: { quantifier: 'that' } }] });
  }
  if ((m = l.match(/^(.+?) enter tapped$/))) {
    const o = readObject(m[1]);
    if (o) return rp({ kind: 'enters_tapped', what: o });
  }
  // Panharmonicon and its kin (603.2d): "If <something happening> causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time."
  if ((m = l.match(/^If (.+?) causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time$/))) {
    let cause: TriggerEvent | null = null;
    let c: RegExpMatchArray | null;
    if ((c = m[1].match(/^(an? .+?) entering(?: the battlefield)?$/))) { const o = readObject(c[1].replace(/ or an? /g, ' or ')); cause = o ? { on: 'enters', what: o } : null; }
    else if ((c = m[1].match(/^(an? .+?) (attacking|dying)$/))) { const o = readObject(c[1]); cause = o ? { on: c[2] === 'attacking' ? 'attacks' : 'dies', what: o } : null; }
    else if (/^turning a face-down permanent face up$/.test(m[1])) cause = { on: 'turned_face_up', what: { quantifier: 'a', noun: 'permanent' } };
    if (cause) return rp({ kind: 'multiply', what: 'triggers', plus: 1, who: 'you', cause, filter: { quantifier: 'a', noun: 'permanent', controller: 'you' } });
  }
  // Damage doubling (Gisela's first half, Furnace of Rath, Fiery Emancipation).
  if (/^If a source would deal damage to an opponent or a permanent an opponent controls, that source deals double that damage to that player or permanent instead$/.test(l)) {
    return rp({ kind: 'multiply', what: 'damage', factor: 2, to: { quantifier: 'a', noun: 'permanent', controller: 'opponent', orPlayer: 'opponent' } });
  }
  if ((m = l.match(/^If a source you control would deal damage to a permanent or player, it deals (double|triple) that damage to that permanent or player instead$/))) {
    return rp({ kind: 'multiply', what: 'damage', factor: m[1] === 'double' ? 2 : 3, who: 'you' });
  }
  // "If a [red or artifact] source you control would deal [noncombat] damage to an opponent [or a permanent an
  // opponent controls], it deals that much damage plus N instead."
  if ((m = l.match(/^If an? (?:(.+) )?source you control would deal (noncombat )?damage to an opponent( or a permanent an opponent controls)?, it deals that much damage plus (\w+) instead$/))) {
    const plus = readNumber(m[4]);
    const kinds = (m[1] ?? '').split(' or ').filter(Boolean).map((w): ObjectSpec | null => (COLORS.includes(w) ? { quantifier: 'a', colors: [w] } : CARD_TYPES.includes(w) ? { quantifier: 'a', types: [w] } : null));
    if (typeof plus === 'number' && !kinds.includes(null)) {
      return rp({ kind: 'multiply', what: 'damage', plus, ...(m[2] ? { noncombatOnly: true } : {}), source: { quantifier: 'a', noun: 'object', controller: 'you', ...(kinds.length ? { anyOf: kinds as ObjectSpec[] } : {}) }, to: m[3] ? { quantifier: 'a', noun: 'permanent', controller: 'opponent', orPlayer: 'opponent' } : 'each_opponent' });
    }
  }
  // "If a creature an opponent controls would die, exile it instead."
  if ((m = l.match(/^If (an? .+?) would die, exile it instead$/))) {
    const o = readObject(m[1]);
    if (o) return rp({ kind: 'instead', event: { on: 'dies', what: o }, effects: [{ kind: 'exile', what: { quantifier: 'that' } }] });
  }
  if (
    /^If an effect would create one or more tokens under your control, it creates twice that many of those tokens instead$/.test(l) ||
    /^If one or more tokens would be created under your control, twice that many of those tokens are created instead$/.test(l)
  ) {
    return rp({ kind: 'multiply', what: 'tokens', factor: 2, who: 'you' });
  }
  // 614.1a: "those tokens plus an additional [token] are created instead": one more token of another kind for each creation.
  if ((m = l.match(/^If one or more (artifact |creature |enchantment |land )?tokens would be created under your control, those tokens plus an additional (.+? tokens?(?: with .+?)?) are created instead$/))) {
    const made = readEffect(`create a ${m[2]}`);
    if (made?.kind === 'create_token' && !made.token.copyOf) return rp({ kind: 'multiply', what: 'tokens', who: 'you', ...(m[1] ? { filter: { quantifier: 'a', types: [m[1].trim()] } } : {}), also: made.token });
  }
  // Mana Reflection, Nyxbloom Ancient (106.12b): "If you tap a permanent for mana, it produces twice / three times as much of that mana instead".
  if ((m = l.match(/^If you tap (a permanent|a land) for mana, it produces (twice|three times) as much of (?:that|the) mana instead$/))) {
    return rp({ kind: 'multiply', what: 'mana', factor: m[2] === 'twice' ? 2 : 3, who: 'you', filter: m[1] === 'a land' ? { quantifier: 'a', types: ['land'] } : { quantifier: 'a', noun: 'permanent' } });
  }
  if (/^If an effect would put one or more counters on a permanent you control, it puts twice that many of those counters on that permanent instead$/.test(l)) {
    return rp({ kind: 'multiply', what: 'counters', factor: 2, filter: { quantifier: 'a', noun: 'permanent', controller: 'you' }, effectOnly: true });
  }
  if ((m = l.match(/^If one or more \+1\/\+1 counters would be put on a (creature|permanent) you control, (that many plus one|twice that many) \+1\/\+1 counters are put on (?:it|that creature|that permanent) instead$/))) {
    const filter: ObjectSpec = m[1] === 'creature' ? { quantifier: 'a', types: ['creature'], controller: 'you' } : { quantifier: 'a', noun: 'permanent', controller: 'you' };
    return rp({ kind: 'multiply', what: 'counters', counter: '+1/+1', filter, ...(m[2] === 'twice that many' ? { factor: 2 } : { plus: 1 }) });
  }
  return null;
}

function readStatic(line: string): StaticEffect | null {
  const ctl = line.match(/^you control (enchanted (?:creature|permanent|artifact|land|planeswalker))$/i);
  if (ctl) {
    const o = readObject(ctl[1].toLowerCase());
    if (o) return { kind: 'control', what: o, who: 'you', layer: '2' };
  }
  let m = line.match(/^(.+?) gets? ([+-]\d+)\/([+-]\d+)$/);
  if (m) {
    const o = readObject(m[1]);
    if (o) return { kind: 'pump_all', what: o, power: Number(m[2]), toughness: Number(m[3]), layer: '7c' };
  }
  m = line.match(new RegExp(`^(.+?) (?:have|has) ((?:${KEYWORDS_GRANTABLE})(?:(?:, | and |, and )(?:${KEYWORDS_GRANTABLE}))*)$`, 'i'));
  if (m) {
    const o = readObject(m[1]);
    if (o) return { kind: 'grant_all', what: o, keywords: m[2].toLowerCase().split(/, and |, | and /), layer: '6' };
  }
  // "This creature can't be blocked by creatures with power 2 or less" (Questing Beast), "… by more than one creature" is not read.
  m = line.match(/^(.+?) can't be blocked by (.+)$/);
  if (m && !/more than|except/.test(m[2])) {
    const o = readObject(m[1]);
    const by = readObject(/^(an?|each|all) /.test(m[2]) ? m[2] : `each ${m[2]}`);
    if (o && by) return { kind: 'cant', what: o, action: 'be_blocked', by: { ...by, quantifier: 'a' } };
  }
  // "Combat damage that would be dealt by creatures you control can't be prevented." (Questing Beast)
  m = line.match(/^combat damage that would be dealt by (.+?) can't be prevented$/i);
  if (m) {
    const o = readObject(m[1]);
    if (o) return { kind: 'cant', what: { ...o, quantifier: 'each' }, action: 'have_combat_damage_prevented' };
  }
  // 508.1c / 509.1b: "This creature can only attack alone." / "… can't attack alone." / "… can't block alone."
  m = line.match(/^(.+?) (can only|can't) (attack|block) alone$/);
  if (m) {
    const o = readObject(m[1]);
    if (o) return { kind: 'cant', what: o, action: m[3] as 'attack', detail: m[2] === 'can only' ? 'unless_alone' : 'alone' };
  }
  m = line.match(/^(.+?) can't (block|attack|be blocked|be countered)$/);
  if (m) {
    const o = readObject(m[1]);
    if (o) return { kind: 'cant', what: o, action: m[2].replace(' ', '_') as 'block' };
  }
  // 702.3b: "This creature can attack as though it didn't have defender." / "… can attack players who attacked you
  // during their last turn as though it didn't have defender."
  m = line.match(/^(.+?) can attack (players who attacked you during their last turn )?as though it didn't have defender$/);
  if (m) {
    const o = readObject(m[1]);
    if (o) return { kind: 'attack_despite_defender', what: o, ...(m[2] ? { whom: 'attacked_you_last_turn' as const } : {}) };
  }
  // 702.122 / 702.171: "This creature (saddles Mounts and) crews Vehicles as though its power were 2 greater" /
  // "… using its toughness rather than its power".
  m = line.match(/^(.+?) (saddles Mounts and crews Vehicles|crews Vehicles|saddles Mounts) (?:as though its power were (\d+) greater|(using its toughness rather than its power))$/);
  if (m) {
    const o = readObject(m[1]);
    const only = m[2] === 'crews Vehicles' ? { only: 'crew' as const } : m[2] === 'saddles Mounts' ? { only: 'saddle' as const } : {};
    if (o) return { kind: 'crew_power', what: o, ...(m[3] ? { plus: Number(m[3]) } : { useToughness: true }), ...only };
  }
  // "This creature can block any number of creatures."
  m = line.match(/^(.+?) can block any number of creatures$/);
  if (m) {
    const o = readObject(m[1]);
    if (o) return { kind: 'extra_block', what: o, amount: 'any' };
  }
  m = line.match(/^(.+?) doesn't untap during (?:your|its controller's) untap step$/);
  if (m) {
    const o = readObject(m[1]);
    if (o) return { kind: 'cant', what: o, action: 'untap' };
  }
  return null;
}

// ─── Lines and cards ──────────────────────────────────────────────────────────

/**
 * What a bare "it" stands for, decided once the ability is read: the target chosen earlier in the
 * ability ("Put a +1/+1 counter on up to one target creature. It gains first strike…"), else the
 * object the trigger is about ("Whenever a creature you control dies, return it…"), else the card.
 */
function resolveIt(effects: Effect[], aboutOther: boolean, isSpell = false): Effect[] {
  // The last object the text named: "it" is that one.
  // In an instant or sorcery "it" is never the spell: it is what the spell just acted on (608.2c).
  let last: 'this' | 'that' = aboutOther || isSpell ? 'that' : 'this';
  // "Creatures you control get +1/+1. Untap those creatures.": the same group again.
  let group: ObjectSpec | null = null;
  const walk = (v: unknown): void => {
    if (!v || typeof v !== 'object') return;
    if (Array.isArray(v)) return v.forEach(walk);
    const o = v as Record<string, unknown>;
    if (IT_REFS.has(o) && last === 'that') o.quantifier = 'that';
    if (THEY_REFS.has(o) && group) { THEY_REFS.delete(o); Object.assign(o, JSON.parse(JSON.stringify(group))); return; }
    Object.values(o).forEach(walk);
  };
  const flat = effects.flatMap((e) => (e.kind === 'reflexive' ? e.effects : [e]));
  for (const e of flat) {
    walk(e);
    const what = (e as { what?: unknown }).what;
    if (what && typeof what === 'object' && !THEY_REFS.has(what)) group = ['each', 'another_each'].includes((what as ObjectSpec).quantifier) ? (what as ObjectSpec) : null;
    if (/"quantifier":"[a-z_]*target"|"any_target"|"target_player_or_planeswalker"/.test(JSON.stringify(e)) || (e.kind === 'unparsed' && /\btarget\b/i.test(e.text))) last = 'that';
    // "Put a +1/+1 counter on this creature and it can't be blocked": the card was just named.
    else if (what && typeof what === 'object' && (what as ObjectSpec).quantifier === 'this' && !IT_REFS.has(what)) last = 'this';
  }
  return effects;
}

/** True when a trigger is about some object other than the card it is on ("whenever a creature dies"). */
function aboutOtherObject(ev: TriggerEvent): boolean {
  if (ev.on === 'any_of') return ev.events.every(aboutOtherObject);
  const what = (ev as { what?: unknown }).what;
  return !!what && typeof what === 'object' && 'quantifier' in what && (what as ObjectSpec).quantifier !== 'this';
}

/** Keyword abilities with an optional parameter: "Ward {2}", "Protection from red", "Equip {1}". */
function readKeywordLine(line: string, keywords: string[], rules: Map<string, string>): Ability[] | null {
  const out: Ability[] = [];
  // 702.138: "Escape—{3}{B}{B}, Exile four other cards from your graveyard."
  const esc = line.match(/^Escape—((?:\{[^}]+\})+), Exile (\w+) other cards? from your graveyard\.?$/i);
  const escN = esc ? readNumber(esc[2]) : null;
  if (esc && typeof escN === 'number' && keywords.includes('escape')) {
    const rule = rules.get('escape');
    return [{ kind: 'keyword', name: 'escape', param: esc[1], ...(rule ? { rule } : {}), cost: [{ kind: 'mana', mana: esc[1] }, { kind: 'exile', what: { quantifier: 'another', noun: 'card', zone: 'graveyard', controller: 'you', count: escN } }] }];
  }
  for (const part of line.split(/[,;] /)) {
    const p = part.toLowerCase();
    const k = keywords.find((kw) => p === kw || p.startsWith(`${kw} `) || p.startsWith(`${kw}—`));
    if (!k) return null;
    const param = part.slice(k.length).replace(/^[ —]+/, '').trim();
    if (param.includes(':')) return null;
    const rule = rules.get(k);
    // A cost that isn't plain mana ("Ward—Pay 2 life."): structured, when every part of it is read.
    if (k === 'ward' && p.startsWith(`${k}—`) && !/^(\{[^}]+\})+\.?$/.test(param) && line.split(/[,;] /).length === 1) {
      const cost = readCosts(param.replace(/\.$/, ''));
      // `param` keeps the words: the engine's ward payment reads it today and leaves a worded cost to the players.
      if (cost.every((c) => c.kind !== 'unparsed')) { out.push({ kind: 'keyword', name: k, param, ...(rule ? { rule } : {}), cost }); continue; }
    }
    out.push({ kind: 'keyword', name: k, ...(param ? { param } : {}), ...(rule ? { rule } : {}) });
  }
  return out;
}

/** "This spell can't be countered" works while the card is a spell, not on the battlefield. */
function staticAbility(effect: StaticEffect): Ability {
  // Abilities about casting or countering the card itself work while it is being cast or is a spell.
  const onStack =
    (effect.kind === 'cant' && effect.action === 'be_countered' && effect.what?.quantifier === 'this') ||
    (effect.kind === 'cost_change' && effect.what.quantifier === 'this') ||
    effect.kind === 'alt_cost';
  return { kind: 'static', effect, ...(onStack ? { zone: 'stack' as const } : {}) };
}

/** An instant or sorcery is one spell: its paragraphs resolve in order as a single `spell` ability (rule 608.2c). */
function mergeSpell(abilities: Ability[]): Ability[] {
  const spells = abilities.filter((a): a is Extract<Ability, { kind: 'spell' }> => a.kind === 'spell');
  if (spells.length < 2) return abilities;
  const merged: Ability = {
    kind: 'spell',
    effects: spells.flatMap((s) => s.effects),
    ...(spells.some((s) => s.additionalCosts) ? { additionalCosts: spells.flatMap((s) => s.additionalCosts ?? []) } : {}),
  };
  let placed = false;
  return abilities.flatMap((a): Ability[] => (a.kind !== 'spell' ? [a] : placed ? [] : ((placed = true), [merged])));
}

export interface ReaderContext {
  /** Lower-cased keyword abilities, longest first (keywordMatcher). */
  keywords: string[];
  /** Lower-cased keyword → CR rule number (from rules/data/keywords.json). */
  keywordRules?: Map<string, string>;
}

const COMMANDER_BOTH = /^Choose one\. If you control a commander as you cast this, you may choose both instead\.$/;
const SPREE_LINE = /^\+ (?:\{[^}]+\})+ — /;

/** Group "Choose one —" with the "• mode" lines under it. */
function groupModes(lines: string[]): string[] {
  const out: string[] = [];
  for (const l of lines) {
    if (l.startsWith('•') && out.length && (/—$|—\s*$/.test(out[out.length - 1].split('\n')[0]) || COMMANDER_BOTH.test(out[out.length - 1].split('\n')[0]))) {
      out[out.length - 1] += `\n${l}`;
    } else if (SPREE_LINE.test(l) && out.length && SPREE_LINE.test(out[out.length - 1])) {
      // Spree (702.172): the "+ {cost} — effect" lines are the modes of one spell.
      out[out.length - 1] += `\n${l}`;
    } else {
      out.push(l);
    }
  }
  return out;
}

export function readLine(rawLine: string, isSpell: boolean, ctx: ReaderContext): Ability[] {
  // 702.177a: "Exhaust — [cost]: [effect]" is that activated ability, activated only once.
  const exhaust = rawLine.match(/^Exhaust — ([\s\S]+)$/);
  if (exhaust) {
    const read = readLine(exhaust[1], false, ctx);
    return read.length === 1 && read[0].kind === 'activated' ? [{ ...read[0], keyword: 'exhaust' }] : [{ kind: 'unparsed', text: rawLine }];
  }
  // 702.142a: "Boast — [cost]: [effect]" is that activated ability, only if this creature attacked this turn and only once each turn.
  const boast = rawLine.match(/^Boast — ([\s\S]+)$/);
  if (boast) {
    const read = readLine(boast[1], false, ctx);
    return read.length === 1 && read[0].kind === 'activated' && !read[0].restriction
      ? [{ ...read[0], keyword: 'boast', oncePerTurn: true, restriction: { kind: 'this_turn', event: { on: 'attacks', what: { quantifier: 'this' } } } }] : [{ kind: 'unparsed', text: rawLine }];
  }
  // 702.169a, 720.3a: "To solve — [condition]" is "At the beginning of your end step, if [condition] and this Case is not solved, it becomes solved."
  const toSolve = rawLine.match(/^To solve — (.+?)\.?$/);
  if (toSolve) {
    const met = readCondition(toSolve[1]);
    return typeof met === 'string' ? [{ kind: 'unparsed', text: rawLine }]
      : [{ kind: 'triggered', event: { on: 'step', step: 'end', whose: 'your' }, condition: { kind: 'and', of: [met, { kind: 'not', of: { kind: 'solved' } }] }, effects: [{ kind: 'keyword_action', name: 'solve', what: { quantifier: 'this' }, rule: '720.3' }] }];
  }
  // 702.169b-d, 702.186b: "Solved — [ability]" / "∞ — [ability]" works only while this permanent is solved / harnessed.
  const while_ = rawLine.match(/^(Solved|∞) — ([\s\S]+)$/);
  if (while_) {
    const only: Condition = { kind: while_[1] === 'Solved' ? 'solved' : 'harnessed' };
    const read = readLine(while_[2], false, ctx);
    const both = (c: Condition | undefined): Condition => (c === undefined ? only : { kind: 'and', of: [only, c] });
    if (read.some((a) => !['static', 'triggered', 'activated'].includes(a.kind) || (a.kind === 'triggered' && a.condition !== undefined))) return [{ kind: 'unparsed', text: rawLine }];
    return read.map((a) => (a.kind === 'activated' ? { ...a, restriction: both(a.restriction) } : a.kind === 'triggered' ? { ...a, condition: only, conditionOnTrigger: true } : a.kind === 'static' ? { ...a, condition: both(a.condition) } : a));
  }
  activeCtx = ctx;
  // 702.178a: "Max speed — [ability]" works only while its controller's speed is 4, and the engine doesn't track speed
  // (702.179): left unread, so the card says "by hand" instead of having the ability all the time.
  if (/^Max speed — /i.test(rawLine)) return [{ kind: 'unparsed', text: rawLine }];
  const line = dropAbilityWord(rawLine);
  // Strive (207.2c): "this spell costs {1}{G} more to cast for each target beyond the first".
  const strive = line.match(/^this (?:spell )?costs ((?:\{[^}]+\})+) more to cast for each target beyond the first\.?$/i);
  if (strive) return [{ kind: 'keyword', name: 'strive', param: strive[1] }];
  const kw = readKeywordLine(line, ctx.keywords, ctx.keywordRules ?? new Map());
  if (kw) return kw;

  // Sagas (714): "I, II — effect" is a chapter ability, triggering when that many lore counters are on it.
  const chapter = rawLine.match(/^((?:[IVX]+)(?:, [IVX]+)*) — ([\s\S]+)$/);
  if (chapter) {
    const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
    const chapters = chapter[1].split(', ').map((r) => ROMAN.indexOf(r) + 1);
    if (chapters.every((n) => n > 0)) return [{ kind: 'triggered', event: { on: 'chapter', chapters }, effects: guardThatMuch(resolveIt(readEffects(dropAbilityWord(chapter[2])).effects, false), false) }];
  }

  // Modal: "Choose one —\n• A\n• B"; the commander cycle's "Choose one. If you control a commander as you cast this spell, you may choose both instead."
  const both = line.split('\n')[0].match(COMMANDER_BOTH) ? line.replace(/^[^\n]+/, 'Choose one —') : null;
  const modal = (both ?? line).match(/^(?:(.+?), )?[Cc]hoose (one|two|one or both|one or more|any number) —\n([\s\S]+)$/);
  if (modal) {
    const modes = modal[3].split('\n').map((l) => guardThatMuch(resolveIt(readEffects(dropAbilityWord(l.replace(/^•\s*/, ''))).effects, false, isSpell), false));
    const [min, max] = { one: [1, 1], two: [2, 2], 'one or both': [1, 2], 'one or more': [1, modes.length], 'any number': [0, modes.length] }[modal[2]] as [number, number];
    const effect: Effect = { kind: 'choose_modes', min, max, modes, ...(both ? { allIf: { kind: 'controls' as const, who: 'you' as const, what: { quantifier: 'a' as const, is: ['commander' as const] }, atLeast: 1 } } : {}) };
    if (!modal[1]) return [isSpell ? { kind: 'spell', effects: [effect] } : { kind: 'unparsed', text: rawLine }];
    const trig = readTrigger(modal[1]);
    return [trig ? { kind: 'triggered', event: trig, effects: [effect] } : { kind: 'unparsed', text: rawLine }];
  }

  // Spree (702.172a): choose one or more modes, paying each chosen mode's extra cost.
  if (isSpell && SPREE_LINE.test(line)) {
    const parts = line.split('\n').map((l) => l.match(/^\+ ((?:\{[^}]+\})+) — (.+)$/));
    if (parts.every(Boolean)) {
      const modes = parts.map((p) => guardThatMuch(resolveIt(readEffects(p![2]).effects, false, true), false));
      return [{ kind: 'spell', effects: [{ kind: 'choose_modes', min: 1, max: modes.length, modes, modeCosts: parts.map((p) => p![1]) }] }];
    }
  }

  const wholeLine = readWholeLine(line, ctx);
  if (wholeLine) return wholeLine;

  // Triggered: "When/Whenever/At …, effect."
  const ONCE = / This ability triggers only once each turn\.$/;
  const trig = line.replace(ONCE, '').match(/^((?:When|Whenever|At) [^,]+), (?:if ([^,]+), )?(.+)$/);
  if (trig) {
    // "Whenever this attacks while you control …", "When this enters during the declare attackers step": a
    // condition that is part of the event, checked only as it triggers (not an intervening "if", 603.4).
    let head = trig[1];
    let whileCondition: Condition | undefined;
    const whileM = head.match(/^(Whenever .+? attacks) while (.+)$/);
    const duringM = head.match(/^(When(?:ever)? .+? enters) during (?:the|(your)) (declare attackers step|declare blockers step|combat damage step|upkeep|end step|draw step)$/);
    if (whileM && readTrigger(whileM[1])) { head = whileM[1]; whileCondition = readCondition(whileM[2]); }
    else if (duringM && readTrigger(duringM[1])) { head = duringM[1]; whileCondition = stepCondition(duringM[3], !!duringM[2]); }
    const event = readTrigger(head);
    if (!event) return [{ kind: 'unparsed', text: rawLine }];
    // "Whenever you cast a spell, if mana from a Treasure was spent to cast it": a fact about the spell, so part of what is cast.
    let ifCondition: Condition | undefined = trig[2] ? readCondition(trig[2]) : undefined;
    if (event.on === 'cast' && ifCondition && typeof ifCondition === 'object' && ifCondition.kind === 'mana_spent_from') { event.what = { ...event.what, manaSpentFrom: ifCondition.what }; ifCondition = undefined; }
    const conditions = [ifCondition, whileCondition].filter((c): c is Condition => c !== undefined);
    const condition: Condition | undefined = conditions.length > 1 ? { kind: 'and', of: conditions } : conditions[0];
    const selfIs = (on: string) => event.on === on && (event as { what?: ObjectSpec }).what?.quantifier === 'this';
    readingDiesSelf = selfIs('dies');
    readingDiesOther = event.on === 'dies' && !readingDiesSelf;
    readingSelfToGraveyard = selfIs('put_into_graveyard');
    const { effects: readAs, optional } = readEffects(trig[3]);
    readingDiesSelf = false;
    readingDiesOther = false;
    readingSelfToGraveyard = false;
    // An Aura's "when enchanted creature dies, return this card to its owner's hand" (603.6e): by the time it
    // resolves the Aura card is in its owner's graveyard, and it is found there.
    const auraGone = (event.on === 'dies' || event.on === 'leaves') && (event as { what?: ObjectSpec }).what?.quantifier === 'enchanted';
    const read = auraGone ? readAs.map((e): Effect => (e.kind === 'bounce' && e.to === 'hand' && e.what.quantifier === 'this' ? { kind: 'return_from_graveyard', what: { quantifier: 'this' }, to: 'hand' } : e)) : readAs;
    // "That many": the damage dealt, the life gained or lost, or how many of "one or more" it was.
    const counted = ['deals_combat_damage_to_player', 'deals_damage', 'dealt_damage', 'gains_life', 'loses_life'].includes(event.on) || (event as { what?: ObjectSpec }).what?.quantifier === 'one_or_more';
    let effects = guardThatMuch(resolveIt(read, aboutOtherObject(event)), counted);
    // "When you cast this spell, copy it": the spell itself (a copy of a permanent spell becomes a token, 707.10f).
    if (selfIs('cast') && effects.length === 1 && effects[0].kind === 'unparsed' && /^copy it\.?$/i.test(effects[0].text.trim())) effects = [{ kind: 'copy_spell', what: { quantifier: 'this' } }];
    return [{
      kind: 'triggered', event, ...(condition !== undefined ? { condition } : {}), ...(whileCondition !== undefined && ifCondition === undefined ? { conditionOnTrigger: true } : {}), ...(optional ? { optional } : {}),
      ...(ONCE.test(line) ? { oncePerTurn: true } : {}),
      // "When you cast this spell": it triggers from the stack.
      ...(selfIs('cast') ? { zone: 'stack' as const } : {}), effects,
    }];
  }

  // Activated: "cost: effect."
  const colon = line.search(/: /);
  if (colon > 0 && !line.slice(0, colon).includes('"')) {
    const costs = readCosts(line.slice(0, colon));
    let rest = line.slice(colon + 2);
    let timing: 'sorcery' | undefined;
    const extra: Partial<Extract<Ability, { kind: 'activated' }>> = {};
    // Riders after the effect, in any order.
    for (let again = true; again; ) {
      again = false;
      let t: RegExpMatchArray | null;
      if ((t = rest.match(/ Activate only as a sorcery and only if ([^.]+)\.$/) ?? rest.match(/ Activate only if ([^.]+?) and only as a sorcery\.$/))) {
        timing = 'sorcery';
        extra.restriction = readCondition(t[1]);
        rest = rest.slice(0, t.index);
        again = true;
      } else if (/ Activate only as a sorcery\.$/.test(rest)) {
        timing = 'sorcery';
        rest = rest.replace(/ Activate only as a sorcery\.$/, '');
        again = true;
      } else if ((t = rest.match(/ Activate only if ([^.]+)\.$/))) {
        extra.restriction = readCondition(t[1]);
        rest = rest.slice(0, t.index);
        again = true;
      } else if ((t = rest.match(/ Activate only once each turn\.$/))) {
        extra.oncePerTurn = true;
        rest = rest.slice(0, t.index);
        again = true;
      } else if ((t = rest.match(/ This ability costs \{(\d+)\} less to activate for each ([^.]+)\.$/))) {
        const per = perAmount(t[2]);
        if (per) {
          extra.costChange = { delta: `-{${t[1]}}`, per };
          rest = rest.slice(0, t.index);
          again = true;
        }
      }
    }
    // "Discard this" / "Exile this from your hand": activated from hand (channel and friends).
    if (costs.some((c) => c.kind === 'discard' && c.what?.quantifier === 'this') || /Exile this from your hand/i.test(line.slice(0, colon))) extra.zone = 'hand';
    if (/Exile this from your graveyard/i.test(line.slice(0, colon))) extra.zone = 'graveyard';
    const effects = guardThatMuch(resolveIt(readEffectsAsking(rest), false), false);
    // Rule 605.1a: could add mana, has no target, isn't a loyalty ability. A rider ("… deals 1 damage to you") doesn't change that.
    const addsMana = (e: Effect): boolean => e.kind === 'add_mana' || (e.kind === 'if' && e.then.every(addsMana) && !!e.else?.every(addsMana));
    const isManaAbility =
      effects.some(addsMana) &&
      !costs.some((c) => c.kind === 'loyalty') &&
      // (605.1a: neither its cost nor its effect moves a card to or from a library.)
      !costs.some((c) => c.kind === 'mill') && !/"kind":"(?:mill|draw|search_library|dig|impulse|surveil)"/.test(JSON.stringify(effects)) &&
      !/"(?:target|up_to_target|another_target|any_target|target_player|target_opponent)"/.test(JSON.stringify(effects));
    return [{ kind: 'activated', costs, effects, isManaAbility, ...(timing ? { timing } : {}), ...extra }];
  }

  // Replacement: enters tapped.
  const tapped = line.match(/^this enters tapped(?: unless (.+))?\.$/i);
  if (tapped) return [{ kind: 'replacement', effect: { kind: 'enters_tapped', ...(tapped[1] ? { unless: readCondition(tapped[1]) } : {}) } }];
  // "If you control two or more other lands, this enters tapped": tapped unless that isn't so.
  const tappedIf = line.match(/^If (.+), this enters tapped\.$/i);
  if (tappedIf) return [{ kind: 'replacement', effect: { kind: 'enters_tapped', unless: { kind: 'not', of: readCondition(tappedIf[1]) } } }];
  // "This enters tapped with six stun counters on it": both, as it enters (614.1c-d).
  const tappedWith = line.match(/^this enters tapped with (\w+) ([+-]1\/[+-]1|\w+) counters? on it\.$/i);
  if (tappedWith && typeof readNumber(tappedWith[1]) === 'number') return [{ kind: 'replacement', effect: { kind: 'enters_tapped' } }, { kind: 'replacement', effect: { kind: 'enters_with_counters', counter: tappedWith[2].toLowerCase(), amount: readNumber(tappedWith[1])! } }];

  if (isSpell) {
    const st = readStatic(line.replace(/\.$/, ''));
    if (st) return [staticAbility(st)];
    const extra = line.match(/^As an additional cost to cast this, (.+)\.$/i);
    if (extra) {
      const cost = readCosts(capitalFirst(extra[1]));
      return [{ kind: 'spell', effects: [], additionalCosts: cost }];
    }
    const effects = readEffectsAsking(line);
    return [{ kind: 'spell', effects: guardThatMuch(resolveIt(effects, false, true), false) }];
  }

  const st = readStatic(line.replace(/\.$/, ''));
  if (st) return [staticAbility(st)];
  return [{ kind: 'unparsed', text: rawLine }];
}

export interface ReaderCard {
  oracle_id: string;
  name: string;
  oracle_text?: string;
  type_line?: string;
  card_faces?: { name: string; oracle_text?: string; type_line?: string }[];
}

const PAID: Record<string, NonNullable<ObjectSpec['paid']>> = { sacrifice: 'sacrificed', discard: 'discarded', exile: 'exiled', choose: 'chosen', reveal: 'chosen' };
/** "Sacrifice a creature: draw cards equal to its power": the numbers about "it" say which one, the one the cost took. */
function namePaid(a: Ability): Ability {
  const costs = a.kind === 'activated' ? a.costs : a.kind === 'spell' ? a.additionalCosts ?? [] : [];
  const took = costs.flatMap((c) => (c.kind === 'one_of' ? c.options.flat() : [c])).find((c) => c.kind in PAID && 'what' in c && c.what && typeof c.what === 'object' && c.what.quantifier !== 'this');
  if (!took || !('effects' in a)) return a;
  const what = (took as { what: ObjectSpec }).what;
  const named: ObjectSpec = { quantifier: 'that', paid: PAID[took.kind], ...(what.types ? { types: what.types } : {}) };
  const walk = (v: unknown): unknown => {
    if (!v || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map(walk);
    const o = v as Record<string, unknown>;
    if ('stat' in o && 'of' in o && JSON.stringify(o.of) === '{"quantifier":"that"}') return { ...o, of: named };
    return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, walk(x)]));
  };
  return { ...a, effects: walk(a.effects) as typeof a.effects } as Ability;
}

export function readCard(card: ReaderCard, ctx: ReaderContext): CardBehaviour {
  // Split permanents (Rooms, 709.5): "A // B" with the halves' text either side of a "//" line. Each
  // half is its own face, with its own name, type line and abilities.
  const halves = !card.card_faces?.length && card.name.includes(' // ') ? (card.oracle_text ?? '').split(/\n\/\/\n/) : [];
  const halfNames = card.name.split(' // ');
  const halfTypes = (card.type_line ?? '').split(' // ');
  const faces = card.card_faces?.length
    ? card.card_faces.map((f) => ({ name: f.name, text: f.oracle_text, type: f.type_line ?? card.type_line }))
    : halves.length === halfNames.length && halves.length > 1
      ? halves.map((text, i) => ({ name: halfNames[i], text, type: halfTypes[i] ?? card.type_line }))
      : [{ name: card.name, text: card.oracle_text, type: card.type_line }];
  return {
    oracleId: card.oracle_id,
    name: card.name,
    faces: faces.map((f) => {
      const isSpell = /\b(Instant|Sorcery)\b/.test(f.type ?? '');
      const lines = groupModes(abilityLines(normaliseSelf(f.text ?? '', f.name, f.type ?? '')));
      // Classes (716): "{cost}: Level N" gains the level (a sorcery-speed activated ability); the lines after it work from that level on.
      let level = 0;
      // Station cards (722.2): "N+ | …" opens a station symbol; that line and the ones after it (up to the next symbol)
      // are abilities the permanent has only with N or more charge counters on it.
      let station: number | null = null;
      const isStation = /^station\b/im.test(f.text ?? '');
      let leveler = false;
      const abilities = lines.flatMap((l): Ability[] => {
        // Leveler cards (711.2): what is printed under a LEVEL line holds only at those levels: it stays in the card's words (by hand), never always-on.
        if (/^LEVEL \d+(?:-\d+|\+)$/.test(l.trim())) leveler = true;
        if (leveler) return [{ kind: 'unparsed', text: l }];
        const sym = isStation ? l.match(/^(\d+)\+ \| ([\s\S]+)$/) : null;
        if (sym) station = Number(sym[1]);
        if (isStation && station !== null) {
          const text = sym ? sym[2] : l;
          const charged: Condition = { kind: 'compare', left: { counters: 'charge', on: { quantifier: 'this' } }, op: '>=', right: station };
          const read = readLine(text, isSpell, ctx);
          const words = read.filter((x) => x.kind === 'keyword').map((x) => (x.kind === 'keyword' ? `${x.name}${x.param ? ` ${x.param}` : ''}`.toLowerCase() : ''));
          const rest = read.filter((x) => x.kind !== 'keyword');
          const held = rest.map((x): Ability | null => (x.kind === 'static' && !x.condition ? { ...x, condition: charged }
            : x.kind === 'activated' && !x.restriction ? { ...x, restriction: charged }
            : x.kind === 'triggered' && !x.condition ? { ...x, condition: charged, conditionOnTrigger: true } : null));
          if (held.some((x) => x === null) || read.some((x) => x.kind === 'keyword' && x.cost)) return [{ kind: 'unparsed', text: l }];
          return [...(words.length ? [{ kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'this' }, keywords: words, layer: '6' }, condition: charged } as Ability] : []), ...(held as Ability[])];
        }
        const up = /\bClass\b/.test(f.type ?? '') ? l.match(/^((?:\{[^}]+\})+): Level (\d+)$/) : null;
        if (up) {
          level = Number(up[2]);
          return [{ kind: 'activated', costs: [{ kind: 'mana', mana: up[1] }], effects: [{ kind: 'level_up', to: level }], isManaAbility: false, timing: 'sorcery' }];
        }
        const read = readLine(l, isSpell, ctx);
        if (!level) return read;
        // A keyword can't carry a level: such a line stays in the card's words.
        return read.every((a) => a.kind !== 'keyword' && a.kind !== 'spell') ? read.map((a) => (a.kind === 'unparsed' ? a : { ...a, level })) as Ability[] : [{ kind: 'unparsed', text: l }];
      });
      return { name: f.name, abilities: (isSpell ? mergeSpell(abilities) : abilities).map(namePaid) };
    }),
    source: 'reader',
    version: 1,
    schema: 1,
  };
}
